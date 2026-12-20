"""
BeeYield Swarm & Supervisor Governance Module (`swarm-r5-governance`).

Vercel Serverless Compatible (pure stdlib + fastapi + pydantic; zero top-level
backend, torch, cv2, scipy, librosa, or httpx imports).

Defines the canonical 5-swarm execution topology, role charters, structural
invariants, Overall Supervisor actions (`report`, `hire`, `fire`, `advise`,
`oversee`), and FastAPI governance endpoints:
  - GET  / OPTIONS /api/v1/swarms/governance         (public-safe topology & oversight report)
  - POST / OPTIONS /api/v1/swarms/governance/action  (sole-admin JWT protected; 404 otherwise)
"""

from __future__ import annotations

from collections import OrderedDict
from copy import deepcopy
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
import logging
import threading
import uuid
from typing import Any, Dict, List, Literal, Optional, Tuple

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

logger = logging.getLogger("beeyield.swarm_governance")

VALID_SPECIALIST_LEVELS = ("mid", "senior")
OVERALL_SUPERVISOR_POWERS: Tuple[str, ...] = (
    "report",
    "hire",
    "fire",
    "advise",
    "oversee",
)
_MAX_AUDIT_EVENTS = 250
_MAX_ADVISORIES_PER_SWARM = 50


@dataclass
class OverallSupervisor:
    supervisor_id: str
    name: str
    title: str
    powers: Tuple[str, ...]
    mandate: str
    status: str = "active"


@dataclass
class SwarmSupervisor:
    role_id: str
    title: str
    charter: str
    level: str = "senior"
    status: str = "active"


@dataclass
class SwarmAssistant:
    role_id: str
    title: str
    charter: str
    level: str = "mid"
    status: str = "active"


@dataclass
class SpecialistRole:
    role_id: str
    title: str
    level: Literal["mid", "senior"]
    charter: str
    status: str = "active"


@dataclass
class SwarmAdvisory:
    advisory_id: str
    target_swarm_id: str
    topic: str
    guidance: str
    issued_by: str
    issued_at: str


@dataclass
class SwarmUnit:
    swarm_id: str
    edit_scope: str
    owned_files: Tuple[str, ...]
    supervisor: SwarmSupervisor
    assistant: SwarmAssistant
    specialists: List[SpecialistRole]
    advisories: List[SwarmAdvisory] = field(default_factory=list)
    status: str = "active"


class SupervisorActionRequest(BaseModel):
    action: str = Field(..., min_length=1, max_length=32)
    target_swarm_id: Optional[str] = Field(default=None, max_length=64)
    role_id: Optional[str] = Field(default=None, max_length=64)
    role_title: Optional[str] = Field(default=None, max_length=120)
    level: Optional[str] = Field(default=None, max_length=16)
    charter: Optional[str] = Field(default=None, max_length=400)
    role_type: Optional[str] = Field(default="specialist", max_length=32)
    topic: Optional[str] = Field(default=None, max_length=160)
    guidance: Optional[str] = Field(default=None, max_length=1000)
    reason: Optional[str] = Field(default=None, max_length=400)
    replacement_title: Optional[str] = Field(default=None, max_length=120)
    replacement_charter: Optional[str] = Field(default=None, max_length=400)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _cors_headers(request: Optional[Request] = None) -> Dict[str, str]:
    try:
        from api._security_guards import strict_cors_headers
    except ImportError:
        from _security_guards import strict_cors_headers  # type: ignore
    return strict_cors_headers(request)


async def _require_admin_user_proxy(request: Request) -> Tuple[Optional[Dict[str, Any]], Optional[JSONResponse]]:
    try:
        from api._admin_beeyield import _require_admin_user
    except ImportError:
        from _admin_beeyield import _require_admin_user  # type: ignore
    return await _require_admin_user(request)


def _build_seed_overall_supervisor() -> OverallSupervisor:
    return OverallSupervisor(
        supervisor_id="overall-supervisor-01",
        name="Chief AI & Engineering Supervisor",
        title="Overall Supervisor of Swarm Supervisors",
        powers=OVERALL_SUPERVISOR_POWERS,
        mandate=(
            "Reports progress and risks, hires mid/senior specialists, fires or replaces "
            "blocked/underperforming roles, advises Swarm Supervisors on architecture and research, "
            "and oversees cross-swarm integration and Gate 1 verification."
        ),
        status="active",
    )


def _build_seed_swarms() -> "OrderedDict[str, SwarmUnit]":
    swarms = [
        SwarmUnit(
            swarm_id="swarm-r1-models",
            edit_scope="R1 Sensor, Acoustic & Satellite Models",
            owned_files=(
                "ml/beesound_ai/beesound/calibration_v5.py",
                "ml/fusion/benchmark_sensor_acoustic_satellite.py",
                "ml/fusion/artifacts/sensor_acoustic_satellite_validation.json",
                "api/_acoustic_edge.py",
                "api/_satellite_polygon_grid.py",
                "src/lib/multimodal-colony-fusion.ts",
                "ml/tests/test_sensor_acoustic_satellite_r1.py",
                "api/tests/test_r1_acoustic_satellite_models.py",
            ),
            supervisor=SwarmSupervisor(
                role_id="r1-supervisor",
                title="Senior Biological Intelligence Supervisor",
                charter="Owns R1 sensor, acoustic, and satellite model integrity, calibration gates, and zero-fabrication compliance.",
            ),
            assistant=SwarmAssistant(
                role_id="r1-assistant",
                title="ML Validation Assistant",
                charter="Prepares reproducible calibration fixtures, tracks benchmark JSON artifacts, and verifies cross-modal contracts.",
            ),
            specialists=[
                SpecialistRole(
                    role_id="r1-bioacoustics-sr",
                    title="Senior Bioacoustics Researcher",
                    level="senior",
                    charter="Maintains EdgeSoundPipelineV5 calibration, Track B Pollination PAM scoring, and acoustic quarantine guards.",
                ),
                SpecialistRole(
                    role_id="r1-fusion-sr",
                    title="Senior Multimodal Fusion Engineer",
                    level="senior",
                    charter="Owns sensor/acoustic/satellite fusion logic, thermal/weight phenology tracks, and validation benchmarks.",
                ),
                SpecialistRole(
                    role_id="r1-satellite-mid",
                    title="Mid-Level Satellite EO Engineer",
                    level="mid",
                    charter="Maintains polygon-grid agronomic summaries, core/forage drop-point audits, and cloud-masking guards.",
                ),
            ],
        ),
        SwarmUnit(
            swarm_id="swarm-r2-dashboard",
            edit_scope="R2 BeeYield Dashboard Tools",
            owned_files=(
                "api/_dashboard_command.py",
                "src/lib/dashboardExport.ts",
                "src/pages/BeeCalculatorSuite.tsx",
                "src/components/beeyield/UserHourlyDataHub.tsx",
                "src/components/beeyield/ReportsExportsView.tsx",
                "src/components/beeyield/DashboardCommandPalette.tsx",
                "src/components/beeyield/DashboardHomeView.tsx",
                "api/tests/test_dashboard_command_r2.py",
            ),
            supervisor=SwarmSupervisor(
                role_id="r2-supervisor",
                title="Senior Frontend Systems Supervisor",
                charter="Owns dashboard UX stability, system diagnostics visibility, export sanitization, and regression-free command navigation.",
            ),
            assistant=SwarmAssistant(
                role_id="r2-assistant",
                title="Dashboard QA Assistant",
                charter="Verifies TypeScript parity, CSV formula-injection safety, and optional backend status integration.",
            ),
            specialists=[
                SpecialistRole(
                    role_id="r2-react-arch-sr",
                    title="Senior React/Telemetry Architect",
                    level="senior",
                    charter="Owns DashboardHomeView live diagnostics, UserHourlyDataHub nectar readiness, and DashboardCommandPalette.",
                ),
                SpecialistRole(
                    role_id="r2-export-calc-mid",
                    title="Mid-Level Export & Calculator Engineer",
                    level="mid",
                    charter="Maintains finite clamping in BeeCalculatorSuite, safe JSON/CSV export helpers, and offline report fallback.",
                ),
            ],
        ),
        SwarmUnit(
            swarm_id="swarm-r3-ceba-vercel",
            edit_scope="R3 Ceba Hourly Training & Daily Manifest",
            owned_files=(
                "vercel.json",
                "api/_ceba_training_pipeline.py",
                "api/_satellite_hourly.py",
                "supabase/migrations/20261220090000_ceba_hourly_training_manifests.sql",
                "src/components/beeyield/CebaTrainingReportsPanel.tsx",
                "api/tests/test_ceba_hourly_training_vercel.py",
            ),
            supervisor=SwarmSupervisor(
                role_id="r3-supervisor",
                title="Senior Cloud & Data Platform Supervisor",
                charter="Owns Vercel cron reliability, anti-hallucination training gates, daily SHA-256 manifests, and concise update outputs.",
            ),
            assistant=SwarmAssistant(
                role_id="r3-assistant",
                title="Pipeline Ops Assistant",
                charter="Tracks Supabase schema RLS alignment, cold-start read-back tests, and hourly/daily summary formatting.",
            ),
            specialists=[
                SpecialistRole(
                    role_id="r3-vercel-sr",
                    title="Senior Serverless/Vercel Backend Engineer",
                    level="senior",
                    charter="Maintains pure-stdlib Vercel training endpoints, CRON_SECRET/sole-admin auth, and PII-free summaries.",
                ),
                SpecialistRole(
                    role_id="r3-pipeline-mid",
                    title="Mid-Level Data Pipeline & Supabase Engineer",
                    level="mid",
                    charter="Owns Supabase REST read/write helpers, RLS migration integrity, and CebaTrainingReportsPanel integration.",
                ),
            ],
        ),
        SwarmUnit(
            swarm_id="swarm-r4-team",
            edit_scope="R4 Timothy Chief AI Officer & CEO Update",
            owned_files=(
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
            ),
            supervisor=SwarmSupervisor(
                role_id="r4-supervisor",
                title="Senior Brand & Content Governance Supervisor",
                charter="Ensures Timothy Nduva's Chief AI Officer and CEO titles and verbatim Biological Intelligence text remain consistent everywhere.",
            ),
            assistant=SwarmAssistant(
                role_id="r4-assistant",
                title="SEO & Structured-Data Assistant",
                charter="Checks JSON-LD, llms.txt/llms-full.txt synchronization, and bilingual Swahili attribution parity.",
            ),
            specialists=[
                SpecialistRole(
                    role_id="r4-content-sr",
                    title="Senior Frontend Content Engineer",
                    level="senior",
                    charter="Maintains Team, LeadershipSection, OurStory, and report templates with exact leadership copy.",
                ),
                SpecialistRole(
                    role_id="r4-geo-seo-mid",
                    title="Mid-Level Schema/GEO-SEO Engineer",
                    level="mid",
                    charter="Maintains index.html structured data, GEO-SEO generation scripts, and backend company team endpoint.",
                ),
            ],
        ),
        SwarmUnit(
            swarm_id="swarm-r5-governance",
            edit_scope="R5 Swarm Governance Module, Docs & API Integration",
            owned_files=(
                "api/_swarm_governance.py",
                "api/index.py",
                "src/lib/swarm-governance.ts",
                "src/components/beeyield/SwarmGovernancePanel.tsx",
                "src/components/beeyield/lovable_ai/SettingsPage.tsx",
                "docs/SWARM_SUPERVISOR_GOVERNANCE.md",
                "api/tests/test_swarm_governance.py",
            ),
            supervisor=SwarmSupervisor(
                role_id="r5-supervisor",
                title="Senior Platform Governance Supervisor",
                charter="Owns Wave 2 integration, swarm invariant verification, Overall Supervisor powers, and governance documentation.",
            ),
            assistant=SwarmAssistant(
                role_id="r5-assistant",
                title="Governance Audit Assistant",
                charter="Tracks disjoint ownership audits, API contract parity between Python and TypeScript, and pytest isolation.",
            ),
            specialists=[
                SpecialistRole(
                    role_id="r5-dist-sys-sr",
                    title="Senior Distributed Systems Architect",
                    level="senior",
                    charter="Designs invariant validation, hire/fire/advise/oversee state transitions, and api/index.py route registration.",
                ),
                SpecialistRole(
                    role_id="r5-gov-test-mid",
                    title="Mid-Level Governance & API Test Engineer",
                    level="mid",
                    charter="Maintains SwarmGovernancePanel UI integration, sole-admin route concealment, and governance unit/API tests.",
                ),
            ],
        ),
    ]
    return OrderedDict((s.swarm_id, s) for s in swarms)


_STATE_LOCK = threading.RLock()
_OVERALL_SUPERVISOR: OverallSupervisor = _build_seed_overall_supervisor()
_SWARMS: "OrderedDict[str, SwarmUnit]" = _build_seed_swarms()
_AUDIT_LOG: List[Dict[str, Any]] = []
_LATEST_OVERSIGHT_REPORT: Optional[Dict[str, Any]] = None


def _record_audit_event(event: Dict[str, Any]) -> Dict[str, Any]:
    _AUDIT_LOG.append(event)
    if len(_AUDIT_LOG) > _MAX_AUDIT_EVENTS:
        del _AUDIT_LOG[: len(_AUDIT_LOG) - _MAX_AUDIT_EVENTS]
    return event


def _serialize_swarm(unit: SwarmUnit) -> Dict[str, Any]:
    return {
        "swarm_id": unit.swarm_id,
        "edit_scope": unit.edit_scope,
        "owned_files": list(unit.owned_files),
        "supervisor": asdict(unit.supervisor),
        "assistant": asdict(unit.assistant),
        "specialists": [asdict(sp) for sp in unit.specialists],
        "advisories": [asdict(adv) for adv in unit.advisories],
        "status": unit.status,
    }


def _serialize_overall_supervisor(sup: OverallSupervisor) -> Dict[str, Any]:
    data = asdict(sup)
    data["powers"] = list(sup.powers)
    return data


def validate_swarm_invariants(
    swarms: Optional[Dict[str, SwarmUnit]] = None,
    overall_supervisor: Optional[OverallSupervisor] = None,
) -> Dict[str, Any]:
    """
    Validate all structural governance invariants:
      1. Exactly 1 active overall_supervisor with all 5 powers:
         ("report", "hire", "fire", "advise", "oversee").
      2. Every swarm has 1 active supervisor, 1 active assistant, and >= 1
         active specialist strictly at "mid" or "senior" level.
      3. Pairwise disjoint owned_files across all swarms (zero overlap).
    """
    with _STATE_LOCK:
        target_swarms = swarms if swarms is not None else _SWARMS
        target_overall = overall_supervisor if overall_supervisor is not None else _OVERALL_SUPERVISOR

        violations: List[str] = []

        # 1. Overall supervisor checks
        if target_overall is None or target_overall.status != "active":
            violations.append("Exactly one active overall_supervisor is required.")
        else:
            if tuple(target_overall.powers) != OVERALL_SUPERVISOR_POWERS and set(target_overall.powers) != set(OVERALL_SUPERVISOR_POWERS):
                violations.append(
                    f"overall_supervisor powers must equal {list(OVERALL_SUPERVISOR_POWERS)}, got {list(target_overall.powers)}."
                )

        if not target_swarms:
            violations.append("At least one swarm unit must be registered.")

        # 2. Per-swarm role hierarchy & mid/senior specialist checks
        # 3. Disjoint file ownership matrix checks
        file_owners: Dict[str, List[str]] = {}
        for swarm_id, unit in target_swarms.items():
            if unit.supervisor is None or unit.supervisor.status != "active":
                violations.append(f"Swarm '{swarm_id}' must have 1 active supervisor.")
            if unit.assistant is None or unit.assistant.status != "active":
                violations.append(f"Swarm '{swarm_id}' must have 1 active assistant.")

            active_specialists = [sp for sp in unit.specialists if sp.status == "active"]
            if len(active_specialists) < 1:
                violations.append(f"Swarm '{swarm_id}' must have >= 1 active specialist.")

            for sp in unit.specialists:
                if sp.level not in VALID_SPECIALIST_LEVELS:
                    violations.append(
                        f"Swarm '{swarm_id}' specialist '{sp.role_id}' has invalid level '{sp.level}'; must be 'mid' or 'senior'."
                    )

            seen_in_swarm = set()
            for fpath in unit.owned_files:
                norm_path = str(fpath).strip()
                if not norm_path:
                    violations.append(f"Swarm '{swarm_id}' contains an empty owned_files entry.")
                    continue
                if norm_path in seen_in_swarm:
                    violations.append(f"Swarm '{swarm_id}' lists duplicate owned file '{norm_path}'.")
                    continue
                seen_in_swarm.add(norm_path)
                file_owners.setdefault(norm_path, []).append(swarm_id)

        overlapping_files = {
            path: owners for path, owners in file_owners.items() if len(owners) > 1
        }
        for path, owners in sorted(overlapping_files.items()):
            violations.append(
                f"Disjoint ownership violation: '{path}' is claimed by multiple swarms {owners}."
            )

        return {
            "valid": len(violations) == 0,
            "checked_at": _utc_now_iso(),
            "swarms_checked": len(target_swarms),
            "unique_owned_files": len(file_owners),
            "overlapping_files": overlapping_files,
            "violations": violations,
        }


def _build_oversight_report() -> Dict[str, Any]:
    invariants = validate_swarm_invariants()
    total_specialists = 0
    senior_count = 0
    mid_count = 0
    swarm_summaries: List[Dict[str, Any]] = []

    for unit in _SWARMS.values():
        active_specs = [sp for sp in unit.specialists if sp.status == "active"]
        sr = sum(1 for sp in active_specs if sp.level == "senior")
        mid = sum(1 for sp in active_specs if sp.level == "mid")
        total_specialists += len(active_specs)
        senior_count += sr
        mid_count += mid
        swarm_summaries.append(
            {
                "swarm_id": unit.swarm_id,
                "edit_scope": unit.edit_scope,
                "status": unit.status,
                "supervisor": unit.supervisor.title,
                "assistant": unit.assistant.title,
                "active_specialists": len(active_specs),
                "senior_specialists": sr,
                "mid_specialists": mid,
                "owned_files_count": len(unit.owned_files),
                "advisories_count": len(unit.advisories),
            }
        )

    hired_count = sum(1 for ev in _AUDIT_LOG if ev.get("action") == "hire")
    fired_count = sum(1 for ev in _AUDIT_LOG if ev.get("action") == "fire")

    return {
        "report_id": f"gov-report-{uuid.uuid4().hex[:10]}",
        "generated_at": _utc_now_iso(),
        "overall_supervisor": _OVERALL_SUPERVISOR.name,
        "powers": list(_OVERALL_SUPERVISOR.powers),
        "swarms_count": len(_SWARMS),
        "total_active_specialists": total_specialists,
        "senior_specialists": senior_count,
        "mid_specialists": mid_count,
        "hired_events": hired_count,
        "fired_events": fired_count,
        "audit_events_count": len(_AUDIT_LOG),
        "invariants": invariants,
        "swarms": swarm_summaries,
    }


def reset_swarm_governance_state() -> None:
    """Restore canonical seed governance topology and clear mutable audit logs for test isolation."""
    global _OVERALL_SUPERVISOR, _SWARMS, _AUDIT_LOG, _LATEST_OVERSIGHT_REPORT
    with _STATE_LOCK:
        _OVERALL_SUPERVISOR = _build_seed_overall_supervisor()
        _SWARMS = _build_seed_swarms()
        _AUDIT_LOG = []
        _LATEST_OVERSIGHT_REPORT = None


def execute_supervisor_action(
    action: str,
    *,
    target_swarm_id: Optional[str] = None,
    role_id: Optional[str] = None,
    role_title: Optional[str] = None,
    level: Optional[str] = None,
    charter: Optional[str] = None,
    role_type: Optional[str] = "specialist",
    topic: Optional[str] = None,
    guidance: Optional[str] = None,
    reason: Optional[str] = None,
    replacement_title: Optional[str] = None,
    replacement_charter: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Execute one of the 5 Overall Supervisor powers:
      - "report": Emit structured status report across all swarms and hire/fire counts.
      - "hire": Add a mid/senior specialist (or replace supervisor/assistant) in a swarm.
      - "fire": Remove/deactivate a specialist or replace supervisor/assistant while
                preserving invariants (never fires Overall Supervisor or leaves <1 specialist).
      - "advise": Attach an architectural/research advisory to a target swarm.
      - "oversee": Run invariant & readiness verification across all swarms and log audit result.
    """
    global _LATEST_OVERSIGHT_REPORT
    act = str(action or "").strip().lower()
    if act not in OVERALL_SUPERVISOR_POWERS:
        raise ValueError(
            f"Unsupported supervisor action '{action}'. Must be one of {list(OVERALL_SUPERVISOR_POWERS)}."
        )

    with _STATE_LOCK:
        now_iso = _utc_now_iso()

        if act == "report":
            report = _build_oversight_report()
            _LATEST_OVERSIGHT_REPORT = report
            audit = _record_audit_event(
                {
                    "event_id": f"audit-{uuid.uuid4().hex[:10]}",
                    "action": "report",
                    "actor": _OVERALL_SUPERVISOR.supervisor_id,
                    "target_swarm_id": target_swarm_id,
                    "timestamp": now_iso,
                    "summary": f"Generated governance report across {report['swarms_count']} swarms.",
                }
            )
            return {
                "ok": True,
                "action": "report",
                "report": report,
                "audit_event": audit,
                "invariants": report["invariants"],
            }

        if act == "oversee":
            report = _build_oversight_report()
            _LATEST_OVERSIGHT_REPORT = report
            inv = report["invariants"]
            audit = _record_audit_event(
                {
                    "event_id": f"audit-{uuid.uuid4().hex[:10]}",
                    "action": "oversee",
                    "actor": _OVERALL_SUPERVISOR.supervisor_id,
                    "target_swarm_id": target_swarm_id,
                    "timestamp": now_iso,
                    "invariants_valid": inv["valid"],
                    "summary": (
                        "Oversight verification passed across all swarms."
                        if inv["valid"]
                        else f"Oversight detected {len(inv['violations'])} invariant violation(s)."
                    ),
                }
            )
            return {
                "ok": bool(inv["valid"]),
                "action": "oversee",
                "invariants": inv,
                "oversight_report": report,
                "audit_event": audit,
            }

        # Remaining actions ("hire", "fire", "advise") require a valid target swarm
        # (and "fire" also guards against firing the Overall Supervisor).
        if act == "fire" and role_id and role_id.strip() == _OVERALL_SUPERVISOR.supervisor_id:
            raise ValueError("Cannot fire the Overall Supervisor.")
        if act == "fire" and (role_type or "").strip().lower() == "overall_supervisor":
            raise ValueError("Cannot fire the Overall Supervisor.")

        swarm_key = str(target_swarm_id or "").strip()
        if not swarm_key or swarm_key not in _SWARMS:
            raise ValueError(f"Unknown or missing target_swarm_id '{target_swarm_id}'.")
        unit = _SWARMS[swarm_key]

        if act == "hire":
            r_type = str(role_type or "specialist").strip().lower()
            clean_title = str(role_title or "").strip()
            if not clean_title:
                raise ValueError("role_title is required when hiring a role.")
            clean_charter = str(charter or f"Assigned to {unit.edit_scope}.").strip()

            if r_type == "specialist":
                lvl = str(level or "").strip().lower()
                if lvl not in VALID_SPECIALIST_LEVELS:
                    raise ValueError(
                        f"Specialist level must be 'mid' or 'senior', got '{level}'."
                    )
                new_id = str(role_id or f"{swarm_key}-sp-{uuid.uuid4().hex[:6]}").strip()
                if any(sp.role_id == new_id for sp in unit.specialists):
                    raise ValueError(f"Role '{new_id}' already exists in swarm '{swarm_key}'.")
                new_role = SpecialistRole(
                    role_id=new_id,
                    title=clean_title,
                    level=lvl,  # type: ignore[arg-type]
                    charter=clean_charter,
                    status="active",
                )
                unit.specialists.append(new_role)
                hired_payload = asdict(new_role)
            elif r_type == "supervisor":
                new_id = str(role_id or f"{swarm_key}-sup-{uuid.uuid4().hex[:6]}").strip()
                unit.supervisor = SwarmSupervisor(
                    role_id=new_id,
                    title=clean_title,
                    charter=clean_charter,
                    level="senior",
                    status="active",
                )
                hired_payload = asdict(unit.supervisor)
            elif r_type == "assistant":
                new_id = str(role_id or f"{swarm_key}-asst-{uuid.uuid4().hex[:6]}").strip()
                unit.assistant = SwarmAssistant(
                    role_id=new_id,
                    title=clean_title,
                    charter=clean_charter,
                    level="mid",
                    status="active",
                )
                hired_payload = asdict(unit.assistant)
            else:
                raise ValueError(
                    f"Invalid role_type '{role_type}'; must be 'specialist', 'supervisor', or 'assistant'."
                )

            inv = validate_swarm_invariants()
            audit = _record_audit_event(
                {
                    "event_id": f"audit-{uuid.uuid4().hex[:10]}",
                    "action": "hire",
                    "actor": _OVERALL_SUPERVISOR.supervisor_id,
                    "target_swarm_id": swarm_key,
                    "role_type": r_type,
                    "role": hired_payload,
                    "reason": str(reason or "Capacity expansion").strip(),
                    "timestamp": now_iso,
                }
            )
            return {
                "ok": True,
                "action": "hire",
                "target_swarm_id": swarm_key,
                "hired_role": hired_payload,
                "invariants": inv,
                "audit_event": audit,
            }

        if act == "fire":
            clean_role_id = str(role_id or "").strip()
            if not clean_role_id:
                raise ValueError("role_id is required for 'fire' action.")

            if clean_role_id == unit.supervisor.role_id:
                rep_title = str(replacement_title or role_title or "").strip()
                if not rep_title:
                    raise ValueError(
                        "Cannot remove Swarm Supervisor without a replacement_title."
                    )
                prev = asdict(unit.supervisor)
                new_supervisor = SwarmSupervisor(
                    role_id=f"{swarm_key}-sup-{uuid.uuid4().hex[:6]}",
                    title=rep_title,
                    charter=str(replacement_charter or charter or prev["charter"]).strip(),
                    level="senior",
                    status="active",
                )
                unit.supervisor = new_supervisor
                fired_payload = prev
                replacement_payload: Optional[Dict[str, Any]] = asdict(new_supervisor)
            elif clean_role_id == unit.assistant.role_id:
                rep_title = str(replacement_title or role_title or "").strip()
                if not rep_title:
                    raise ValueError(
                        "Cannot remove Swarm Assistant without a replacement_title."
                    )
                prev = asdict(unit.assistant)
                new_assistant = SwarmAssistant(
                    role_id=f"{swarm_key}-asst-{uuid.uuid4().hex[:6]}",
                    title=rep_title,
                    charter=str(replacement_charter or charter or prev["charter"]).strip(),
                    level="mid",
                    status="active",
                )
                unit.assistant = new_assistant
                fired_payload = prev
                replacement_payload = asdict(new_assistant)
            else:
                idx = next(
                    (i for i, sp in enumerate(unit.specialists) if sp.role_id == clean_role_id),
                    None,
                )
                if idx is None:
                    raise ValueError(
                        f"Role '{clean_role_id}' not found in swarm '{swarm_key}'."
                    )
                target_spec = unit.specialists[idx]
                remaining_active = [
                    sp for i, sp in enumerate(unit.specialists) if i != idx and sp.status == "active"
                ]
                rep_title = str(replacement_title or "").strip()
                if len(remaining_active) < 1 and not rep_title:
                    raise ValueError(
                        f"Cannot fire last active specialist '{clean_role_id}' in '{swarm_key}' without a replacement."
                    )
                rep_spec: Optional[SpecialistRole] = None
                if rep_title:
                    rep_lvl = str(level or target_spec.level).strip().lower()
                    if rep_lvl not in VALID_SPECIALIST_LEVELS:
                        raise ValueError(
                            f"Replacement specialist level must be 'mid' or 'senior', got '{rep_lvl}'."
                        )
                    rep_spec = SpecialistRole(
                        role_id=f"{swarm_key}-sp-{uuid.uuid4().hex[:6]}",
                        title=rep_title,
                        level=rep_lvl,  # type: ignore[arg-type]
                        charter=str(replacement_charter or charter or target_spec.charter).strip(),
                        status="active",
                    )

                # All preconditions validated; perform atomic specialist mutation
                removed = unit.specialists.pop(idx)
                fired_payload = asdict(removed)
                if rep_spec is not None:
                    unit.specialists.append(rep_spec)
                    replacement_payload = asdict(rep_spec)
                else:
                    replacement_payload = None

            inv = validate_swarm_invariants()
            audit = _record_audit_event(
                {
                    "event_id": f"audit-{uuid.uuid4().hex[:10]}",
                    "action": "fire",
                    "actor": _OVERALL_SUPERVISOR.supervisor_id,
                    "target_swarm_id": swarm_key,
                    "fired_role": fired_payload,
                    "replacement_role": replacement_payload,
                    "reason": str(reason or "Supervisor reassignment").strip(),
                    "timestamp": now_iso,
                }
            )
            return {
                "ok": True,
                "action": "fire",
                "target_swarm_id": swarm_key,
                "fired_role": fired_payload,
                "replacement_role": replacement_payload,
                "invariants": inv,
                "audit_event": audit,
            }

        # act == "advise"
        clean_topic = str(topic or "Architecture & Gate Guidance").strip()
        clean_guidance = str(guidance or "").strip()
        if not clean_guidance:
            raise ValueError("guidance is required for 'advise' action.")
        advisory = SwarmAdvisory(
            advisory_id=f"adv-{uuid.uuid4().hex[:8]}",
            target_swarm_id=swarm_key,
            topic=clean_topic,
            guidance=clean_guidance,
            issued_by=_OVERALL_SUPERVISOR.name,
            issued_at=now_iso,
        )
        unit.advisories.append(advisory)
        if len(unit.advisories) > _MAX_ADVISORIES_PER_SWARM:
            del unit.advisories[: len(unit.advisories) - _MAX_ADVISORIES_PER_SWARM]

        inv = validate_swarm_invariants()
        audit = _record_audit_event(
            {
                "event_id": f"audit-{uuid.uuid4().hex[:10]}",
                "action": "advise",
                "actor": _OVERALL_SUPERVISOR.supervisor_id,
                "target_swarm_id": swarm_key,
                "advisory_id": advisory.advisory_id,
                "topic": clean_topic,
                "timestamp": now_iso,
            }
        )
        return {
            "ok": True,
            "action": "advise",
            "target_swarm_id": swarm_key,
            "advisory": asdict(advisory),
            "invariants": inv,
            "audit_event": audit,
        }


def get_governance_topology() -> Dict[str, Any]:
    """Return full public-safe governance topology, charters, invariants, and latest oversight report."""
    with _STATE_LOCK:
        invariants = validate_swarm_invariants()
        latest_report = deepcopy(_LATEST_OVERSIGHT_REPORT) if _LATEST_OVERSIGHT_REPORT else _build_oversight_report()
        return {
            "status": "active" if invariants["valid"] else "degraded",
            "overall_supervisor": _serialize_overall_supervisor(_OVERALL_SUPERVISOR),
            "swarms": [_serialize_swarm(unit) for unit in _SWARMS.values()],
            "invariants": invariants,
            "latest_oversight_report": latest_report,
            "audit_events_count": len(_AUDIT_LOG),
        }


def get_governance_summary() -> Dict[str, Any]:
    """Lightweight status summary consumed by `api/_dashboard_command.py`."""
    with _STATE_LOCK:
        invariants = validate_swarm_invariants()
        return {
            "available": True,
            "status": "active" if invariants["valid"] else "degraded",
            "swarms_count": len(_SWARMS),
            "invariants_valid": bool(invariants["valid"]),
            "overall_supervisor": _OVERALL_SUPERVISOR.name,
            "powers": list(_OVERALL_SUPERVISOR.powers),
            "governance_endpoint": "/api/v1/swarms/governance",
            "audit_events_count": len(_AUDIT_LOG),
        }


def register_swarm_governance_routes(app: FastAPI) -> None:
    """Mount Swarm Governance read and sole-admin action endpoints with strict CORS."""

    @app.options("/api/v1/swarms/governance")
    @app.options("/api/v1/swarms/governance/action")
    async def swarm_governance_options(request: Request):
        return JSONResponse(status_code=200, content={"ok": True}, headers=_cors_headers(request))

    @app.get("/api/v1/swarms/governance")
    async def get_swarm_governance(request: Request):
        return JSONResponse(content=get_governance_topology(), headers=_cors_headers(request))

    @app.post("/api/v1/swarms/governance/action")
    async def post_swarm_governance_action(request: Request):
        cors = _cors_headers(request)
        admin_user, auth_err = await _require_admin_user_proxy(request)
        if auth_err is not None or not admin_user:
            return auth_err or JSONResponse(status_code=404, content={"error": "Not found"}, headers=cors)

        try:
            raw = await request.json()
            if not isinstance(raw, dict):
                return JSONResponse(status_code=400, content={"error": "JSON object required"}, headers=cors)
            req = SupervisorActionRequest(**raw)
        except Exception as exc:
            return JSONResponse(status_code=400, content={"error": f"Invalid action payload: {exc}"}, headers=cors)

        try:
            result = execute_supervisor_action(
                req.action,
                target_swarm_id=req.target_swarm_id,
                role_id=req.role_id,
                role_title=req.role_title,
                level=req.level,
                charter=req.charter,
                role_type=req.role_type,
                topic=req.topic,
                guidance=req.guidance,
                reason=req.reason,
                replacement_title=req.replacement_title,
                replacement_charter=req.replacement_charter,
            )
        except ValueError as exc:
            return JSONResponse(status_code=400, content={"error": str(exc)}, headers=cors)

        return JSONResponse(content=result, headers=cors)
