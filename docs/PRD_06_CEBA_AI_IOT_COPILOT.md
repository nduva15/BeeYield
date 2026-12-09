# PRD-06: Ceba AI IoT Edge & Cloud Apiculture Copilot

**Status:** Active Engineering Specification  
**Depends On:** PRD-05 (`ml/fusion/multimodal_fusion.py`), `backend/app/services/ceba_context_engine.py`, `services/ml-api`  
**Target Deployments:** BeeYield Cloud Backend (FastAPI), Local Gateway / Jetson Orin Nano (`ceba-ai-student-8b` via Ollama), Farmer Mobile / Web Dashboard (`BeeYieldDashboard`).

---

## 1. Objective
Embed **Ceba AI** directly into the BeeYield IoT telemetry and PRD-05 Multimodal Fusion pipeline so farmers receive **plain-English and Kiswahili, sensor-grounded field actions** instead of raw numbers or alarm codes—while guaranteeing zero uncorroborated treatment directives and safe offline degradation in rural East African apiaries.

---

## 2. Core Requirements

### 2.1 Live IoT & PRD-05 Context Injection (`ceba_context_engine.py`)
- `ScopedContextPayload` MUST carry per-hive PRD-05 telemetry and fusion state:
  - `fusion_status` (`healthy`, `robbing_critical`, `swarm_urgent`, `dearth_absconding_risk`, `queenless_alert`, `varroa_action`, `watch_list`, `active_learning_queue`)
  - `fusion_severity` (`none`, `watch_list`, `active_learning_queue`, `advisory`, `urgent_sms`, `critical_sms`)
  - `wcraw_g_per_day`, `wa_amplitude_kg` (Meikle 25h weight phenology)
  - `thermoregulation_index` (ApiSense TI) and `brood_solidity_pct` (FrameSense)
  - `varroa_ile` (BeeVision mites-per-100-bees)
  - `active_learning_pending` (count of unverified borderline/disagreement items for the hive)
- Tenant isolation MUST remain strictly enforced (`user_id` / `apiary_id` / `hive_id` scoping); no cross-tenant sensor leakage is permitted.

### 2.2 Event-Driven IoT Alert Briefs
- Whenever `POST /api/v1/fusion/evaluate` emits `ADVISORY`, `URGENT_SMS`, or `CRITICAL_SMS`:
  1. Generate a concise **≤ 320-character SMS/WhatsApp brief** and an expanded dashboard brief grounded strictly in `FusionDecision.evidence`.
  2. Automatically append `CLINICAL_DISCLOSURE` whenever the decision involves `varroa_action`, `queenless_alert`, or brood disease screening.
  3. Never fabricate sensor readings not present in `ScopedContextPayload`; if a modality is offline (e.g., nighttime vision sleep), explicitly note which active modalities corroborated the alert.

### 2.3 Hybrid Cloud / Edge Routing & Offline Resilience
- **Online (Hybrid Mode):** Route complex multi-hive diagnostics to the cloud teacher model while logging verified responses for distillation.
- **Offline / Intermittent 3G (Edge Mode):** Fall back to local `ceba-ai-student-8b` (Ollama) or deterministic `build_iot_fusion_ceba_brief()` templates on Raspberry Pi / Jetson gateways; queue audit logs locally for sync on reconnect.

---

## 3. Non-Functional Targets & Safety Guardrails
| Metric | Target |
| --- | --- |
| Deterministic IoT alert brief latency (Edge) | `≤ 25 ms` |
| Cloud Ceba AI copilot P95 latency | `≤ 2.5 s` |
| Clinical disclosure compliance on disease/queenless alerts | `100%` |
| Cross-tenant data leakage | `0` (verified by `test_ceba_multi_tenant_isolation.py`) |
| Hallucinated numeric telemetry tolerance | `0` (strictly grounded in `FusionDecision.evidence`) |
