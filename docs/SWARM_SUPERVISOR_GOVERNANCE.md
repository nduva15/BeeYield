# BeeYield Swarm & Supervisor Governance Architecture

**Module Owners:** `api/_swarm_governance.py`, `src/lib/swarm-governance.ts`, `src/components/beeyield/SwarmGovernancePanel.tsx`  
**Status:** Active (Wave 2 Integration)

---

## 1. Governance Overview

BeeYield organizes engineering, research, and platform evolution into **autonomous edit swarms**—one dedicated swarm per edit domain—governed by a strict hierarchical model:

1. **Overall Supervisor (`Chief AI & Engineering Supervisor`):**
   - Oversees all Swarm Supervisors across the platform.
   - Holds five explicit, audited governance powers:
     - **`report`** — Emit structured status reports across all swarms, active specialist counts (senior vs. mid-level), and cumulative hire/fire audit metrics.
     - **`hire`** — Add verified `"mid"` or `"senior"` specialist roles (or replace a Swarm Supervisor / Swarm Assistant) to resolve bottlenecks or expand domain coverage.
     - **`fire`** — Remove or replace underperforming/blocked roles while enforcing hard safety invariants (cannot fire the Overall Supervisor; cannot leave any swarm without a supervisor, without an assistant, or with zero active specialists).
     - **`advise`** — Attach architectural, research, and gate-verification advisories directly to a target swarm.
     - **`oversee`** — Run structural invariant and readiness verification across all swarms and record an oversight audit event.

2. **Per-Swarm Structure (5 Canonical Swarms):**
   Every swarm has:
   - **1 Swarm Supervisor (`senior`)** — Owns milestone acceptance criteria, reviews edits against `SPEC.md`, enforces disjoint file boundaries, and runs swarm tests.
   - **1 Swarm Assistant (`mid`)** — Tracks handoff state, prepares test fixtures and documentation, and verifies cross-swarm contracts and schema parity.
   - **`>= 1` Mid-Level or Senior Specialist Roles (`level` strictly `"mid"` or `"senior"`)** — Execute implementation, calibration, tests, and documentation exclusively inside the swarm's disjoint `owned_files` list.

---

## 2. Canonical Swarm Matrix & Disjoint Edit Boundaries

| Swarm ID | Edit Scope | Swarm Supervisor | Swarm Assistant | Mid-to-Senior Specialist Roles |
| --- | --- | --- | --- | --- |
| `swarm-r1-models` | R1 Sensor, Acoustic & Satellite Models | Senior Biological Intelligence Supervisor | ML Validation Assistant | Senior Bioacoustics Researcher (`senior`), Senior Multimodal Fusion Engineer (`senior`), Mid-Level Satellite EO Engineer (`mid`) |
| `swarm-r2-dashboard` | R2 BeeYield Dashboard Tools | Senior Frontend Systems Supervisor | Dashboard QA Assistant | Senior React/Telemetry Architect (`senior`), Mid-Level Export & Calculator Engineer (`mid`) |
| `swarm-r3-ceba-vercel` | R3 Ceba Hourly Training & Daily Manifest | Senior Cloud & Data Platform Supervisor | Pipeline Ops Assistant | Senior Serverless/Vercel Backend Engineer (`senior`), Mid-Level Data Pipeline & Supabase Engineer (`mid`) |
| `swarm-r4-team` | R4 Timothy Chief AI Officer & CEO Update | Senior Brand & Content Governance Supervisor | SEO & Structured-Data Assistant | Senior Frontend Content Engineer (`senior`), Mid-Level Schema/GEO-SEO Engineer (`mid`) |
| `swarm-r5-governance` | R5 Swarm Governance Module, Docs & API Integration | Senior Platform Governance Supervisor | Governance Audit Assistant | Senior Distributed Systems Architect (`senior`), Mid-Level Governance & API Test Engineer (`mid`) |

### Disjoint File Ownership Matrix

Each swarm's `owned_files` tuple is pairwise disjoint across all swarms:

- **`swarm-r1-models`:** `ml/beesound_ai/beesound/calibration_v5.py`, `ml/fusion/benchmark_sensor_acoustic_satellite.py`, `ml/fusion/artifacts/sensor_acoustic_satellite_validation.json`, `api/_acoustic_edge.py`, `api/_satellite_polygon_grid.py`, `src/lib/multimodal-colony-fusion.ts`, `ml/tests/test_sensor_acoustic_satellite_r1.py`, `api/tests/test_r1_acoustic_satellite_models.py`
- **`swarm-r2-dashboard`:** `api/_dashboard_command.py`, `src/lib/dashboardExport.ts`, `src/pages/BeeCalculatorSuite.tsx`, `src/components/beeyield/UserHourlyDataHub.tsx`, `src/components/beeyield/ReportsExportsView.tsx`, `src/components/beeyield/DashboardCommandPalette.tsx`, `src/components/beeyield/DashboardHomeView.tsx`, `api/tests/test_dashboard_command_r2.py`
- **`swarm-r3-ceba-vercel`:** `vercel.json`, `api/_ceba_training_pipeline.py`, `api/_satellite_hourly.py`, `supabase/migrations/20261220090000_ceba_hourly_training_manifests.sql`, `src/components/beeyield/CebaTrainingReportsPanel.tsx`, `api/tests/test_ceba_hourly_training_vercel.py`
- **`swarm-r4-team`:** `src/pages/Team.tsx`, `src/components/beeyield/LeadershipSection.tsx`, `index.html`, `public/llms.txt`, `public/index.md`, `scripts/generate-geo-seo.mjs`, `public/llms-full.txt`, `src/pages/PollinationServices.tsx`, `src/pages/PrecisionPollination.tsx`, `src/pages/CropsWePollinate.tsx`, `src/pages/Diseases.tsx`, `src/pages/InLandPollinationPlatform.tsx`, `src/pages/OurStory.tsx`, `src/components/beeyield/lovable_ai/BeeDiseasesPage.tsx`, `src/lib/swahili/kamusiDiagnosticsAI.ts`, `src/lib/esg-report.ts`, `src/lib/impact-report.ts`, `src/data/blogPosts.ts`, `backend/app/api/api_v1/endpoints/company.py`, `api/tests/test_team_timothy_r4.py`
- **`swarm-r5-governance`:** `api/_swarm_governance.py`, `api/index.py`, `src/lib/swarm-governance.ts`, `src/components/beeyield/SwarmGovernancePanel.tsx`, `src/components/beeyield/lovable_ai/SettingsPage.tsx`, `docs/SWARM_SUPERVISOR_GOVERNANCE.md`, `api/tests/test_swarm_governance.py`

---

## 3. Structural Invariants (`validate_swarm_invariants`)

Every topology mutation and oversight pass validates three mandatory invariants:

1. **Single Active Overall Supervisor:** Exactly 1 active `overall_supervisor` holding all 5 powers: `("report", "hire", "fire", "advise", "oversee")`.
2. **Per-Swarm Role Completeness & Seniority Floor:** Each swarm has 1 active `supervisor`, 1 active `assistant`, and `>= 1` active `specialist` whose `level` is strictly `"mid"` or `"senior"` (junior/unclassified levels are rejected).
3. **Zero File Overlap:** No path in `owned_files` may appear twice within a swarm or across multiple swarms.

---

## 4. Escalation & Supervisor Action Protocols

- **Escalation Path:** Specialist -> Swarm Assistant (contract/fixture triage) -> Swarm Supervisor (milestone & `SPEC.md` compliance) -> Overall Supervisor (cross-swarm architecture, hiring/firing, or integration gates).
- **`report`:** Generates a timestamped snapshot (`gov-report-*`) of active swarms, specialist seniority distribution, advisory counts, hire/fire audit tallies, and invariant health.
- **`hire`:** Validates `level` (`"mid"` or `"senior"` for specialists) and non-duplicate `role_id`, appends/updates the role in `target_swarm_id`, re-validates invariants, and appends an audit event.
- **`fire`:** Blocks firing `overall-supervisor-01` (`ValueError`), blocks firing a Swarm Supervisor or Swarm Assistant without a `replacement_title`, and blocks removing the last active specialist in a swarm without a replacement.
- **`advise`:** Appends a bounded `SwarmAdvisory` record (`topic`, `guidance`, `issued_by`, `issued_at`) to `target_swarm_id` and records an audit event.
- **`oversee`:** Executes `validate_swarm_invariants()`, updates `latest_oversight_report`, and logs the pass/fail result.

---

## 5. API Contract & Security

### `GET /api/v1/swarms/governance` (+ `OPTIONS`)
- **Access:** Public-safe read-only (no secrets, credentials, or PII).
- **CORS:** Origin-locked via `strict_cors_headers(request)`.
- **Response:** `{ status, overall_supervisor, swarms, invariants, latest_oversight_report, audit_events_count }`.

### `POST /api/v1/swarms/governance/action` (+ `OPTIONS`)
- **Access:** Protected by verified sole-admin JWT (`_require_admin_user`). Unauthenticated or non-admin requests receive **`404 Not found`** (sole-admin concealment policy).
- **CORS:** Origin-locked via `strict_cors_headers(request)`.
- **Request Body:**
  ```json
  {
    "action": "report | hire | fire | advise | oversee",
    "target_swarm_id": "swarm-r1-models",
    "role_id": "optional-role-id",
    "role_title": "Optional Role Title",
    "level": "mid | senior",
    "charter": "Optional role charter",
    "role_type": "specialist | supervisor | assistant",
    "topic": "Optional advisory topic",
    "guidance": "Required for advise",
    "reason": "Optional audit reason",
    "replacement_title": "Required when replacing supervisor/assistant or last specialist"
  }
  ```

### Dashboard & UI Integration
- `api/_dashboard_command.py` includes `swarm_governance` via `get_governance_summary()` inside `GET /api/v1/dashboard/system-status`.
- `src/components/beeyield/SwarmGovernancePanel.tsx` fetches live governance state from `/api/v1/swarms/governance` (falling back to static parity when offline) and is mounted in `SettingsPage.tsx` under the **About BeeYield AI** tab.
