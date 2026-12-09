# BeeVision & BeeHealthAI — IoT Edge & Error-Minimization PRD (v3.0)

| Field | Value |
|---|---|
| **Document Owner** | BeeYield Engineering & Apiculture Science |
| **Version / Status** | `v3.0` — Production & Field-Rollout Specification |
| **Scientific Parity** | Full 1-for-1 parity with **BeeYield Edge Sound Analysis v4.1** |
| **Primary Region** | East Africa (Makueni, Kibwezi, Murang'a, Embu, Kilifi, Arusha) + Global Commercial Orchards |
| **Target Platforms** | Raspberry Pi 4/5, NVIDIA Jetson Nano / Orin Nano, Coral Edge TPU, Android/iOS Mobile Browser (`BeeVision`) |

---

## 1. Problem Statement & Executive Goal

Commercial and smallholder apiaries in East Africa face **27.2% single-season colony losses** (icipe 2023/24) driven by *Varroa destructor*, brood diseases, wax moth, Small Hive Beetle (SHB), predators (*siafu*, *nyegere*), dryland heat (`>38–40°C`), and absconding.

Manual weekly frame inspections are slow, miss early pathology, and frequently **trigger absconding** in defensive *Apis mellifera scutellata* colonies. Existing camera-AI prototypes fail in the field because they:
1. Run uncalibrated softmax classifiers that fire **chronic false alarms** on blurry or shadowed frames.
2. Require constant cloud bandwidth and grid power unavailable in rural dryland orchards.
3. Ignore **cross-modal colony signals** (brood temperature, acoustics, and hive weight).

**Goal:** Deliver a **low-error, edge-first visual apiculture & pollination intelligence engine** running in `< 200 ms` on low-power edge nodes and farmer phones, calibrated to `ECE <= 0.05` and `Disease Precision >= 0.92` at the alert threshold, and fused with **Edge Sound Analysis**, **Apisense In-Hive telemetry**, and **PLIP smart hive scales**.

---

## 2. End-to-End Edge-to-Cloud System Architecture

```mermaid
flowchart TD
    A["Hive / Orchard Camera or Farmer Phone"] --> B["Stage 1: On-Device Optical Quality Gate\n(Laplacian Sharpness >= 58, Luminance 18-92, Contrast >= 35)"]
    B -- "Blurry / Blown Exposure" --> B1["Reject Automated Alert\nPrompt Re-Shoot (15-25 cm, Indirect Daylight)"]
    B -- "Pass (Optimal / Fair)" --> C1["Branch A: INT8 Edge Classifier\n(EfficientNetV2 / MobileNetV3 + Temp Scaling T)"]
    B -- "Pass (Optimal / Fair)" --> C2["Branch B: Edge YOLO Detector\n(YOLOv8n / YOLO11n Varroa & DWV, conf >= 0.50)"]
    C1 --> D["High-Precision Asymmetric Decision Gate\n(Alert >= 0.87 | Suppress 0.60-0.87 | Queue < 0.60)"]
    C2 --> D
    D --> E["Cross-Modal Fusion Engine\n(+ Edge Sound + Apisense 34.5-35.5°C + PLIP Scale)"]
    E -- "Critical / Disease Alert" --> F1["BeeYield Dashboard Bell + Ceba AI\n(EN / Kiswahili Action Checklist)"]
    D -- "Borderline / Uncertain (< 0.87)" --> F2["Offline Active-Learning Queue\n(uncertain_queue.jsonl + 1-Tap Farmer Verification)"]
    F2 -- "200-500 Kenyan Hive Labels" --> F3["Hive-Disjoint Fine-Tuning + Re-Calibration\n(INT8 ONNX OTA Update)"]
```

---

## 3. Parity Matrix: Edge Sound Analysis v4.1 vs. BeeVision IoT Edge v3.0

| Reliability Layer | Edge Sound Analysis (v4.1) | BeeVision IoT Edge (v3.0) |
|---|---|---|
| **1. Input Quality Gate** | SNR (`>=4 dB`), clipping (`<=5%`), `50/60 Hz` hum, `<120 Hz` wind-gust coach | Laplacian sharpness (`>=58`), luminance (`18–92`), contrast (`>=35`) (`ceba-image-utils.ts`) |
| **2. Leakage-Free Validation** | Leave-One-Hive-Out (LOHO) CV | Stratified 5-Fold + **Hive/Apiary-Disjoint Split** (`train.py`) |
| **3. Probability Calibration** | Post-hoc Temperature Scaling (`T`), 10-bin ECE | Post-hoc Temperature Scaling (`fit_temperature_scaling`), **10-bin ECE (`<=0.05`)** + **Multiclass Brier Score** (`metrics.py`) |
| **4. Asymmetric Alerting** | Bee/Not-Bee VAD gate + `Inconclusive` abstention | High-precision disease gate (`>= 0.87`), borderline suppression (`0.60–0.87`), `< 0.60` active-learning queue (`iot_edge_runner.py`) |
| **5. Longitudinal Baseline** | Per-hive acoustic baseline + `σ` drift alerts | Per-hive visual scan history + `Stable / Watch / Alert Escalation` trend (`beevision-ground-truth.ts`) |
| **6. Active Learning Loop** | Offline IndexedDB 1-tap verification (`Confirmed / False Alarm`) | Offline 1-tap verification + JSONL export (`beevision_ground_truth_*.jsonl`) for Kenyan hive fine-tuning |
| **7. Notifications & Language** | `pushCebaAcousticNotification` + EN/SW | `pushCebaVisionNotification` + full **EN / Kiswahili** UI & Web Speech voice readout (`PhotoTriageView.tsx`) |

---

## 4. Formal Functional Requirements (`FR`)

- **FR-1 — Optical Quality Gate:** Reject automated alerting when Laplacian sharpness `< 38` or luminance `< 18` / `> 92`; surface real-time re-shoot guidance in English and Kiswahili.
- **FR-2 — Dual-Branch Visual Inference:** Execute a temperature-calibrated 6-class colony health classifier (`ant_problems`, `small_hive_beetles`, `healthy`, `hive_being_robbed`, `missing_queen`, `varroa_small_hive_beetles`) fused with optional YOLOv8n/YOLO11n Varroa & Deformed-Wing localization (`conf >= 0.50`).
- **FR-3 — 15-Class Farm & Orchard Insect Screening:** Run `< 10 ms` on-device browser screening across 15 agricultural insect classes (`beevision-insect-runtime.ts`), explicitly protecting honeybees (`BENEFICIAL POLLINATOR — DO NOT SPRAY`) and prescribing pollinator-safe East African IPM (pheromone traps, Bt, evening neem `>18:30`).
- **FR-4 — High-Precision Asymmetric Alert Gating:**
  - `critical_alert`: Disease class (`>= 0.87`) **AND** YOLO Varroa detection (`>= 0.50`).
  - `disease_alert`: Disease class (`>= 0.87`) without YOLO confirmation.
  - `varroa_detection_alert`: YOLO Varroa (`>= 0.50`) with classifier `>= 0.60`.
  - `borderline_review`: Disease class (`0.60 <= prob < 0.87`) — **suppress alarm**, queue for review.
  - `uncertain_logged`: Any class (`prob < 0.60`) — ignore for alerting, save to active-learning queue.
- **FR-5 — Cross-Modal Telemetry Fusion:** Combine BeeVision alerts with Apisense brood temperature (`34.5–35.5°C`), PLIP weight curves (`0.1 kg`), and Edge Sound Analysis states before escalating critical apiary interventions.
- **FR-6 — 1-Tap Ground-Truth Verification & JSONL Export:** Allow farmers to label every scan (`Confirmed Physically`, `False Alarm`, `Uncertain — Review Later`) offline and export `JSONL` manifests for periodic local fine-tuning.
- **FR-7 — Per-Hive Longitudinal Visual Drift:** Compute `Stable`, `Watch`, and `Alert Escalation` states across consecutive scans per hive/apiary and push high-precision alerts into the user's CEBA Notifications bell.
- **FR-8 — Multilingual Accessibility:** Support full English & East African Kiswahili (`EN | SW`) across all 7 BeeVision modules, clinical checklists, and hands-free Web Speech readout (`sw-KE` / `en-KE`).

---

## 5. Non-Functional Requirements (`NFR`) & Hardware Envelope

| Target Hardware | Runtime / Format | Latency Target | RAM Budget | Power / Off-Grid Solar Profile |
|---|---|---|---|---|
| **Raspberry Pi 4B (4GB)** | ONNX Runtime INT8 (`mobilenetv3_large_100` / `efficientnetv2_rw_s`) | `<= 200 ms` / image | `< 350 MB` | `4–6 W` active (duty-cycled 1 frame/15 min → 10W solar + 12V LiFePO4) |
| **Raspberry Pi 5 (4–8GB)** | ONNX Runtime INT8 + YOLOv8n INT8 | `<= 95 ms` / image | `< 400 MB` | `5–8 W` active (duty-cycled gateway node) |
| **Jetson Orin Nano** | TensorRT FP16/INT8 (Classifier + YOLOv8n) | `<= 35 ms` / image | `< 800 MB` | `7–15 W` (multi-hive orchard hub) |
| **Coral Edge TPU Host** | TFLite INT8 (`efficientnet_lite0`) | `<= 25 ms` / image | `< 200 MB` | `2–4 W` (ultra-low-power entrance monitor) |
| **Android / iOS Browser** | Canvas 48-D Ensemble + Compressed JPEG (`<=1024px`) | `< 10 ms` local | `< 80 MB` | Offline-first; rural 3G-friendly (`<180 KB` upload) |

- **NFR-1 (Privacy & Tenant Isolation):** Per-user storage keys and Supabase RLS strictly isolate every farmer's images, verification logs, and notifications; zero cross-tenant leakage.
- **NFR-2 (Offline-First Resilience):** Optical quality gate, 15-class local screening, ground-truth verification, and JSONL export operate with **zero internet connection**.
- **NFR-3 (Reproducibility):** Fixed seeds (`42`), saved fold manifests, explicit `temperature`, `brier_score`, `ece_10bin`, and `fold_mean_std` in every training run artifact.

---

## 6. Cross-Modal Fusion Diagnostic Matrix (BeeYield USP)

Single-sensor AI systems struggle with field ambiguity. Fusing **BeeVision** with **Edge Sound**, **Apisense**, and **PLIP** resolves root causes with high certainty:

| BeeVision Signal | Edge Sound Signal | Apisense / PLIP Telemetry | Fused Diagnosis & Escalation |
|---|---|---|---|
| Varroa / DWV (`>=0.87`) + YOLO mite | Elevated distress hum (`>=270 Hz`) | Brood temp irregular (`<33.5°C`) | **Critical Varroa Outbreak:** Immediate 300-bee alcohol wash + honey-flow-safe organic IPM |
| Spotty / chilled brood (`>=0.87`) | Quiet / low wingbeat energy | Brood temp `<=32°C` + cold rain | **Chalkbrood / Brood Chill Risk:** Do NOT open hive `<12°C`; reduce entrance & insulate |
| Wax moth / SHB (`>=0.87`) | Stressed / robbing signature | Steady weight loss (`-0.2 kg/day`) | **Colony Weakening & Pest Takeover:** Confine frames, scrape debris, remove excess empty supers |
| Mango panicles `10–15%` open | Strong morning foraging buzz | PLIP net nectar gain `+0.3 kg/day` | **Optimal Pollination Window:** Lock 48-hour spray moratorium; verify frames-per-acre density |
| Borderline disease (`0.65`) | Calm `Healthy` (`230–250 Hz`) | Brood `34.8°C` stable | **Suppress False Alarm:** Log to `uncertain_queue.jsonl`; avoid unnecessary hive disturbance |

---

## 7. Scientific Validation, Domain-Shift & Release Gates

| Release Gate | Threshold | Verification Module |
|---|---|---|
| **Clean Weighted F1** | `>= 0.96 – 0.98` (mean ± std across 5 folds) | `beehealth/train.py` (`fold_mean_std`) |
| **Minority-Class F1** | `>= 0.85` across every present class | `beehealth/metrics.py` (`min_class_f1_met`) |
| **Disease Precision @ `>=0.87`** | `>= 0.92` | `beehealth/metrics.py` (`evaluate_high_precision_gate`) |
| **Calibration (10-bin ECE)** | `<= 0.05` post-Temperature Scaling | `beehealth/metrics.py` (`ece_met`) |
| **Multiclass Brier Score** | Strictly reduced post-calibration | `beehealth/metrics.py` (`compute_brier_score`) |
| **Domain-Shift Robustness** | `< 5–8%` Weighted F1 drop under blur, low-light, glare & CMOS noise | `beehealth/evaluate.py --domain-shift` |
| **Edge Latency (Pi 4 INT8)** | `<= 200 ms` / image | `beehealth/export_onnx.py --quantize-int8` |

**Mandatory Scientific Disclosure:** BeeVision screens visual pathology, mites, pests, capping %, and floral phenology. Confirmatory physical tests (matchstick ropiness / microscopy for AFB/EFB, 300-bee alcohol wash for *Varroa* %, refractometer `<18.5%` moisture) remain mandatory before major colony treatment or harvest certification.

---

## 8. Field Failure Modes & Mitigations (East Africa)

| Field Risk | Failure Mode | Engineered Mitigation |
|---|---|---|
| **Dryland Dust & Propolis** | Camera lens fogging or bees propolizing entrance lens | Automated Laplacian sharpness drift alert (`Sharp < 38`) flags lens cleaning; recessed PTFE-coated lens hood |
| **Harsh Noon Glare / Deep Shadows** | Blown-out white wax cappings hide larvae/mites | Optical Gate luminance check (`18–92`); indirect-daylight capture prompt; brightness jitter in training |
| **Domain Shift (*A. m. scutellata*)** | European-trained models misclassify darker African bees/comb | Active-learning `uncertain_queue.jsonl` + 200–500 local Kenyan hive fine-tuning protocol |
| **Alert Fatigue → Absconding** | Frequent false alarms cause unnecessary hive openings | Asymmetric `>=0.87` alert gate + cross-modal confirmation with Edge Sound & Apisense temp |
| **Offline Rural Connectivity** | Zero 3G/4G signal at remote Kibwezi stands | 100% local Optical Gate, ONNX/Canvas inference, offline verification queue & deferred sync |

---

## 9. Phased Rollout Roadmap

- **Phase 1 (Complete — Core Engine & Parity):** Temperature calibration, Brier score, high-precision gate (`>=0.87`), INT8 ONNX export, domain-shift CLI (`--domain-shift`), `IoTEdgeBeeNode` fusion runner, 7-module BeeVision UI (`EN | SW`), Optical Quality Gate, 1-tap verification queue, and 7/7 passing unit tests.
- **Phase 2 (Cloud Training & Benchmark Certification):** Train `efficientnetv2_rw_s` + `mobilenetv3_large_100` (5-fold CV + Temperature Scaling) and `yolov8n` Varroa detector in GPU cloud; publish clean vs. domain-shift benchmark report and INT8 Pi 4 latency numbers.
- **Phase 3 (Kenyan Hive Seed Collection & Fine-Tuning):** Collect 200–500 verified *A. m. scutellata* comb/entrance photos across Makueni/Kibwezi (Langstroth, KTBH, Log), run hive-disjoint fine-tuning (`lr=3e-5`), re-calibrate `T`, and validate `<5%` domain-shift drop.
- **Phase 4 (Edge Node Pilot & OTA Loop):** Deploy INT8 ONNX + YOLO Varroa on solar Raspberry Pi / Jetson pilot nodes alongside Apisense & PLIP units; close the quarterly active-learning OTA update cycle.

---

## 10. Implemented Codebase & CLI Reference

| Component | File Path | Key Capability / CLI |
|---|---|---|
| **Calibration & Metrics** | `ml/beehealth_ai/beehealth/metrics.py` | `fit_temperature_scaling`, `compute_brier_score`, `evaluate_high_precision_gate`, ECE |
| **5-Fold Calibrated Trainer** | `ml/beehealth_ai/beehealth/train.py` | `python -m beehealth.train --config configs/iot_edge.yaml --data-dir <dir>` |
| **ONNX + INT8 Exporter** | `ml/beehealth_ai/beehealth/export_onnx.py` | `python -m beehealth.export_onnx --checkpoint best.pt --quantize-int8` |
| **Domain-Shift Evaluator** | `ml/beehealth_ai/beehealth/evaluate.py` | `python -m beehealth.evaluate --checkpoint best.onnx --data-dir <dir> --domain-shift` |
| **IoT Edge Fusion Runner** | `ml/beehealth_ai/beehealth/iot_edge_runner.py` | `IoTEdgeBeeNode`, `evaluate_edge_decision`, `apply_iot_domain_shift`, `quantize_onnx_dynamic_int8` |
| **Edge & YOLO Configs** | `ml/beehealth_ai/configs/iot_edge.yaml`, `varroa_yolo.yaml` | Pi 4 / Jetson / Coral profiles & YOLOv8n Varroa training config |
| **BeeVision Dashboard UI** | `src/components/beeyield/lovable_ai/PhotoTriageView.tsx` | 7 scientific modules, Optical Gate, 1-tap verification, EN/SW + voice |
| **Ground-Truth & Baseline** | `src/lib/beevision-ground-truth.ts` | Offline active-learning queue, JSONL export, per-hive visual trend |
| **On-Device Insect Runtime** | `src/lib/beevision-insect-runtime.ts` | `<10 ms` browser 15-class farm insect classifier |
| **Automated Test Suite** | `ml/beehealth_ai/tests/test_beehealth_core.py` | `pytest -q` (7/7 passing) |
