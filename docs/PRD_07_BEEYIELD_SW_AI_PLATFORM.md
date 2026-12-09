# PRD-07: BeeYield Software AI Integration & Assisted Analysis Platform (`BY-SW-AI-v3.0`)

**Status:** Active Product & Software Engineering Specification  
**Depends On:** PRD-01 (`BV-OPT-v3.0`), PRD-02 (`BV-DET-v3.0`), PRD-03 (`BV-EDGE-v3.0`), PRD-04 (`BS-ACOUSTIC-v5.0`), PRD-05 (`BF-FUSION-v3.0`), PRD-06 (`BV-VAL-AL-v3.0`)  
**Target Software Surfaces:** BeeYield Web Dashboard, Mobile Offline-First PWA (`BeeVision`), Backend Telemetry/AI API, and SMS/WhatsApp Alerting Gateway.

---

## 1. Executive Goal

Embed BeeYield's calibrated multimodal AI stack (`BeeVision v3.0`, `Edge Sound v5.0`, and `Multimodal Fusion v3.0`) directly into the BeeYield software platform and CEBA AI engine so farmers, apiary managers, and agronomists can move from raw sensor charts to **corroborated, explainable, action-ready colony analysis**. The software must operate reliably over intermittent East African 3G networks, localize all insights in **English and Kiswahili (`EN / SW`)**, keep automated SMS false alarms at or below **0.5 alerts per hive per month**, and prevent ungrounded AI hallucinations.

---

## 2. System Integration Architecture (Edge → Software → Analysis)

| Execution Tier | Hosted Components | Primary Responsibility | Connectivity Requirement |
| --- | --- | --- | --- |
| **Tier 1: Browser / Mobile PWA Edge** | `ceba-image-utils.ts`, `beevision-insect-runtime.ts`, IndexedDB Sync Store | Pre-upload Optical Gate (Tenengrad sharpness, glare/shadow clipping, live EN/SW re-shoot coaching), 15-class pollinator spray-safety interlock, offline inspection & 1-tap verification queue | **100% Offline Capable** |
| **Tier 2: Field IoT Edge Nodes** | `iot_edge_runner.py`, `pipeline_v5.py`, `multimodal_fusion.py`, SQLite State | Continuous 24/7 audio/temp/weight phenology, daylight entrance bursts (2-stage *Varroa* ILE), local Bayesian fusion, 3-stage thermal governor, `uncertain_queue.jsonl` staging | **Intermittent / Store-and-Forward** |
| **Tier 3: BeeYield Cloud API & AI Copilot** | AI Inference Service (SAHI + Brood Segmentation), Telemetry Store, Grounded Analysis Copilot, OTA Registry | Server-side SAHI tiling for budget phones, cross-apiary trend analytics, plain-language EN/SW AI analysis & Q&A grounded strictly in fusion JSON, SMS dispatch, 7-day shadow canary OTA rollouts | **Cloud Sync (3G / Wi-Fi)** |

---

## 3. Core Software & Assisted Analysis Features
1. **Guided Inspection & Visual Explainability**: Real-time Optical Gate Viewfinder (`EN / SW`), SAHI bounding boxes + colored dots, 128×128 px Mite Crop Strip, Capped-Brood Solidity Overlay (`%`), and Pollinator Spray-Safety Interlock (`>= 0.45`).
2. **Multimodal Hive Command Center**: Corroborated Alert Banner & Evidence Breakdown ("Why AI Flagged This") + Synchronized 4-Track Phenology Timeline (PLIP Weight, ApiSense Thermal, Sound v5.0, BeeVision).
3. **Grounded AI Analysis Assistant (CEBA Apiculture Copilot)**: Morning Apiary Triage Briefing, Root-Cause Trend Explainer (Pathway A dearth vs Pathway B disturbance), IPM Playbook, and Telemetry Q&A with read-only structured JSON context, zero policy override, and immutable `CLINICAL_DISCLOSURE`.
4. **1-Tap Ground-Truth Verification & Active Learning Hub**: Paired photo/audio verification cards (`Confirmed`, `False Alarm`, `Unsure`) with offline sync and hive-disjoint retraining tags.
5. **Hardware Ops, Propolis Health & Shadow OTA Panel**: Node thermal/solar status, 14-day Propolis Occlusion hardware maintenance alerts, and 10% shadow canary `model_manifest.json` rollout manager.

---

## 4. Implemented Backend Contracts & Data Model
- **SQL Migration:** `supabase/migrations/20261209210000_prd07_multimodal_ai_tables.sql` (`ai_inference_events`, `fusion_decisions`, `hive_persistence_state`, `active_learning_samples`, `copilot_analysis_logs`)
- **API Endpoints (`services/ml-api/app/main.py`):**
  - `POST /api/v1/edge/telemetry-bundle`
  - `POST /api/v1/ai/triage/comb-photo`
  - `POST /api/v1/ai/triage/audio-clip`
  - `GET /api/v1/hives/{hive_id}/analysis-timeline`
  - `POST /api/v1/ai/copilot/analyze`
  - `POST /api/v1/active-learning/verify`
  - `GET /api/v1/ota/manifest/{device_id}`
