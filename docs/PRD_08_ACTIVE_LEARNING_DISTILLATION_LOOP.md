# PRD-08: Closed-Loop Active Learning, Farmer Verification & Student Distillation Engine

**Status:** Active Engineering Specification  
**Depends On:** PRD-05 (`ml/fusion/multimodal_fusion.py`), PRD-06 (Ceba AI), PRD-07 (FrameSense ↔ BeeVision), `services/ml-api/training/`, `backend/data/distillation_candidates.jsonl`

---

## 1. Objective
Continuously improve **BeeVision CV models** (EfficientNetV2 / Swin / YOLOv11 / `sklearn_cv`), **PRD-05 Bayesian Fusion calibration**, and the **edge Ceba AI student model (`ceba-ai-student-8b`)** using real East African field cases captured via cross-modal disagreements and Ceba AI farmer interactions—**without ever training on unverified LLM hallucinations**.

---

## 2. Anti-Hallucination & Data Governance Rules (Mandatory)
1. **Human-in-the-Loop Gate:** Raw Ceba AI responses or single-sensor predictions MUST NEVER enter model training splits automatically. A record is eligible for training export **only if**:
   - `verification_status == "farmer_verified"` (1-tap farmer confirmation or physical inspection ground truth such as alcohol-wash mite count), **OR**
   - `verification_status == "corroborated_multimodal"` (confirmed independently by ≥ 2 physical sensor modalities).
2. **Leakage-Free Retraining:** Exported field samples MUST include `apiary_id` and `hive_id` so retraining scripts enforce **Apiary-Disjoint / Hive-Disjoint Stratified K-Fold CV** (preventing background memorization).
3. **Provenance & Auditability:** Every verified record logs `item_id`, `hive_id`, `predicted_label`, `verified_label`, `source` (`beevision`, `framesense`, `fusion_disagreement`, `ceba_chat`), `verified_by`, and `verified_at`.

---

## 3. Closed-Loop Pipeline Architecture

```mermaid
flowchart TD
  F["PRD-05 Fusion / BeeVision / FrameSense"] -->|"route_to_active_learning = True\nor borderline 0.55-0.85"| Q["Active Learning Queue\n(SQLite: active_learning_queue.db)"]
  Q -->|"Ceba AI 1-Tap Prompt\n+ Grad-CAM Overlay"| V["Farmer Verification\nPOST /api/v1/active-learning/verify"]
  V -->|"Verified Ground Truth Only"| E["Export Engine\nPOST /api/v1/active-learning/export"]
  E -->|"1. Verified Field CSV"| T1["BeeVision / YOLO Retraining\n(train_classifier.py / train_detector.py)"]
  E -->|"2. True/False Alarm Log"| T2["PRD-05 Prior & Temp Scaling Calibration\n(ECE <= 0.04, <0.5 FA/hive/mo)"]
  E -->|"3. Verified Q&A + Telemetry"| T3["Ceba AI Student Distillation\n(backend/data/distillation_candidates.jsonl)"]
```

---

## 4. API Specification (`services/ml-api`)

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/v1/active-learning/queue` | `GET` | List pending or verified active-learning items (filterable by `hive_id`, `status`) |
| `/api/v1/active-learning/enqueue` | `POST` | Manually enqueue a FrameSense/BeeVision/Ceba finding for farmer verification (auto-called when `FusionDecision.route_to_active_learning == True`) |
| `/api/v1/active-learning/verify` | `POST` | Record 1-tap farmer ground-truth confirmation (`verified_label`, `is_true_positive`, optional `alcohol_wash_mites_per_100`, `ceba_finding`, `farmer_notes`) |
| `/api/v1/active-learning/export` | `POST` | Export verified-only records to `services/ml-api/data/verified_field/verified_labels.csv`, `fusion_calibration_log.jsonl`, and append verified Ceba coaching pairs to `backend/data/distillation_candidates.jsonl` |

---

## 5. Retraining & Calibration Cadence
- **Weekly / Per-50 Verified Samples:** Run incremental `train_sklearn_classifier.py` (CPU) or `train_classifier.py --folds 5` (GPU) combining BeeImage + `verified_labels.csv` with Apiary-Disjoint CV; promote new weights only if held-out Kenyan macro-F1 improves and ECE stays `≤ 0.04`.
- **Monthly:** Re-fit PRD-05 `EVENT_PRIORS` and modality weights on `fusion_calibration_log.jsonl`; distil updated `distillation_candidates.jsonl` into `ceba-ai-student-8b`.
