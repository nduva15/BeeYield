# PRD-07: FrameSense ↔ BeeVision ↔ PRD-05 Unified Comb & Pest Pipeline

**Status:** Active Engineering Specification  
**Depends On:** `src/components/FrameSenseToolPage.tsx`, `src/components/beeyield/BeeVisionCVLab.tsx`, `src/services/imageAnalysisService.ts`, `services/ml-api`, `ml/fusion/multimodal_fusion.py`

---

## 1. Objective
Unify **FrameSense** (comb/frame cell coverage & brood pattern analyzer) with **BeeVision** (Varroa, DWV, SHB, ant, wasp, and BeeImage health CV models) and **PRD-05 Multimodal Fusion** so a single comb photo upload produces both comb metrics and corroborated colony-level health decisions—eliminating duplicate uploads and feeding `brood_solidity_pct` directly into PRD-05's queenless/brood-break policy.

---

## 2. Architecture & Data Flow

```mermaid
flowchart LR
  FS["FrameSense Comb Photo\n(Capped/Open Brood, Pollen, Honey)"] -->|"brood_solidity_pct"| VO["PRD-05 VisionObservation"]
  FS -->|"Same Frame Image"| BV["BeeVision ML API\n(/api/v1/image/analyze)"]
  BV -->|"varroa_prob, dwv_prob, shb_prob,\nant_intrusion_prob, quality_score"| VO
  VO -->|"POST /api/v1/fusion/evaluate"| FE["MultimodalFusionEngine\n(+ Edge Sound, ApiSense Temp, PLIP Scale)"]
  FE -->|"FusionDecision"| UI["Unified FrameSense + BeeVision Card\n(Corroborated Alert + Ask Ceba AI + 1-Tap Verify)"]
```

---

## 3. Functional Requirements

### 3.1 Single-Upload Bridge (`runFrameSenseBeeVisionBridge`)
When a user analyzes a frame photo in FrameSense (with an optional `hive_id` / `apiary_id`):
1. Compute FrameSense comb metrics (`brood_solidity_pct` derived from capped + open brood ratio vs empty/scattered cells, pollen/nectar coverage, queen-cell cues).
2. In parallel, submit the same frame image to `POST /api/v1/image/analyze` (BeeVision CV with 4-view TTA).
3. Map combined outputs into a PRD-05 `VisionObservation`:
   - `available = True`
   - `quality_score = min(1.0, max(0.5, avg_detection_confidence))`
   - `brood_solidity_pct = framesense.brood_solidity_pct`
   - `varroa_prob`, `dwv_prob`, `shb_prob`, `ant_intrusion_prob`, `predator_wasp_prob` extracted from BeeVision `disease_indicators` and per-bee detections.
4. Call `POST /api/v1/fusion/evaluate` to fuse the combined visual observation with the hive's rolling `HivePersistenceState` (SQLite) and any available acoustic/thermal/weight telemetry.

### 3.2 Corroboration & Clinical Guardrails
- If `brood_solidity_pct < 70%` **without** sustained acoustic roaring (`queenless_roaring_hours < 24h`) or thermal TI drop, PRD-05 MUST emit `watch_list` (not `queenless_alert`) and set `route_to_active_learning = True` to prevent unnecessary hive opening.
- Any Varroa/DWV/foulbrood screening result MUST display `CLINICAL_DISCLOSURE` (reminding the beekeeper to confirm via COLOSS 300-bee alcohol/soap wash or matchstick ropiness test).

### 3.3 1-Tap Handoffs
- **Ask Ceba AI:** Passes the combined FrameSense + BeeVision + PRD-05 `FusionDecision` summary straight into Ceba AI chat for tailored treatment/management advice.
- **1-Tap Ground-Truth Verification:** Lets the beekeeper confirm or correct the screening finding directly from the result card, feeding PRD-08's Active Learning Queue.

---

## 4. Acceptance Criteria
- Single frame upload in FrameSense triggers BeeVision + PRD-05 Fusion in `≤ 3.0 s` on CPU.
- `brood_solidity_pct` flows cleanly into `POST /api/v1/fusion/evaluate` and appears in `decision.evidence`.
- Graceful offline fallback: if `services/ml-api` is offline, FrameSense still completes local comb analysis and offers an offline retry queue without throwing unhandled errors.
