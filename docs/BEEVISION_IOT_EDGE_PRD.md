# BeeVision & BeeHealthAI — IoT Edge & Error-Minimization PRD (v2.1)

**Status:** Active Engineering Specification  
**Parity Benchmark:** Engineered to match BeeYield's **Edge Sound Analysis v4** scientific standard (quality gates, longitudinal baselines, temperature calibration, high-precision alerting, and offline ground-truth active learning).  
**Target Deployments:** Raspberry Pi 4/5, NVIDIA Jetson Nano / Orin Nano, Coral Edge TPU, and Browser/Mobile Edge (`BeeVision` in the BeeYield Dashboard).

---

## 1. Executive Goal

Deliver a **scientifically rigorous, low-error visual apiculture & pollination intelligence system** that runs reliably on resource-constrained IoT edge nodes and farmer smartphones under harsh East African field conditions (dryland heat, dust, harsh sunlight, low-light hive shadows, motion blur, and intermittent 3G/offline connectivity) while keeping false alarms near zero.

---

## 2. Architecture Parity: Edge Sound Analysis vs. BeeVision IoT Edge

Every reliability safeguard proven in BeeYield's **Edge Sound Analysis** pipeline has an exact visual counterpart in **BeeVision IoT Edge**:

| Scientific Safeguard | Edge Sound Analysis (v4.1) | BeeVision IoT Edge (v2.1) |
|---|---|---|
| **1. Pre-Inference Quality Gate** | SNR (`>=4 dB`), clipping (`<=5%`), `50/60 Hz` hum, `<120 Hz` wind-gust warning | **Optical Quality Gate:** Laplacian sharpness (`>=58`), luminance (`18–92`), contrast (`>=35`), macro focus guidance (`ceba-image-utils.ts`) |
| **2. Leakage-Free Validation** | Leave-One-Hive-Out (LOHO) hive-disjoint CV | Stratified 5-Fold CV + **Hive/Apiary-Disjoint Split** (prevents background/frame leakage) |
| **3. Probability Calibration** | Post-hoc Temperature Scaling (`T`), 10-bin ECE | Post-hoc Temperature Scaling (`fit_temperature_scaling`), **10-bin ECE (`<=0.05`)** + **Multiclass Brier Score** (`metrics.py`) |
| **4. High-Precision Alerting** | Bee/Not-Bee VAD gate + `Inconclusive` abstention | **Asymmetric Disease Gate:** Alert only at calibrated prob `>= 0.87`; suppress borderline (`0.60–0.87`); queue `< 0.60` for active learning (`iot_edge_runner.py`) |
| **5. Longitudinal Drift** | Per-hive acoustic baseline + `σ` drift alerts | Per-hive visual brood-solidity `%` & mite-count trend tracking over consecutive inspections |
| **6. Active Learning & Offline Sync** | Offline IndexedDB 1-tap physical verification queue (`Confirmed / False Alarm`) | `uncertain_queue.jsonl` + 1-tap farmer ground-truth verification for local Kenyan hive fine-tuning |
| **7. Cross-Modal Fusion** | Acoustic state + Apisense temp + Open-Meteo weather | **Classifier + YOLO Varroa Detector + Edge Sound + Apisense Brood Temp (`34.5–35.5°C`) + PLIP Scale** |

---

## 3. Core Functional & Hardware Requirements

### 3.1 Edge Efficiency & Quantization
- **Target Hardware:** Raspberry Pi 4 (4GB/8GB), Raspberry Pi 5, Jetson Nano / Orin Nano, Coral Edge TPU, and mobile browser Canvas/ONNX Runtime.
- **Latency Budget:** `< 150–250 ms` per image on Raspberry Pi 4 CPU (INT8 quantized ONNX / TFLite); `< 35 ms` on Jetson Orin Nano (TensorRT); `< 10 ms` for on-device browser 15-class insect screening.
- **Export Formats:** FP32 ONNX (opset 17) → Dynamic/Static **INT8 ONNX** (`quantize_onnx_dynamic_int8`), TFLite INT8 (for Coral TPU), and TensorRT Engine (for Jetson).
- **Recommended Backbones:**
  - `efficientnetv2_rw_s` — primary accuracy/quantization balance.
  - `mobilenetv3_large_100` — fastest Pi 4 CPU inference (`< 120 ms`).
  - `efficientnet_lite0` — Coral Edge TPU / TFLite INT8 target.

### 3.2 Two-Stage Optical Quality Gate (Mandatory Before Alerting)
Just as wind or clipping invalidates hive audio, motion blur or blown highlights invalidate visual mite/brood diagnosis. Every frame must pass the on-device Optical Gate:
- **Optimal:** Sharpness `>= 58`, Luminance `18–92`, Contrast `>= 35` → full alert eligibility.
- **Fair:** Sharpness `38–57` → advisory output only; suppress automated critical alerts unless YOLO confirms with `conf >= 0.60`.
- **Blurry / Low-Light:** Sharpness `< 38` or Luminance `< 18` / `> 92` → reject for automated alerting; prompt farmer to re-shoot at `15–25 cm` in indirect daylight.

### 3.3 Dual-Branch Vision Architecture
1. **Branch A — Calibrated Disease & Colony Classifier (`configs/iot_edge.yaml`):**
   - 6-class colony health (`ant_problems`, `small_hive_beetles`, `healthy`, `hive_being_robbed`, `missing_queen`, `varroa_small_hive_beetles`) + 15-class Farm & Orchard Insect detector (`beevision-insect-runtime.ts`) protecting beneficial honeybees from accidental spraying.
   - Trained with **IoT-robust augmentations** (motion/Gaussian blur, brightness/contrast jitter, affine shifts, random erasing, JPEG compression) and **fold-isolated inverse-frequency class weights** + label smoothing (`0.05`).
   - Post-hoc **Temperature Scaling (`T`)** fitted strictly on each validation fold so output probabilities reflect true empirical accuracy.
2. **Branch B — Edge YOLO Varroa & Deformed-Wing Detector (`configs/varroa_yolo.yaml`):**
   - `yolov8n` / `yolo11n` at `imgsz=640`, trained with `AdamW`, `patience=30`, and high-precision inference threshold (`conf >= 0.50`) to localize individual *Varroa destructor* mites and Deformed Wing Virus (DWV) bees on entrance or brood-comb images.

### 3.4 High-Precision Operating & Fusion Policy (`iot_edge_runner.py`)
False alarms cause alert fatigue and unnecessary hive openings (which trigger absconding in East African *Apis mellifera scutellata*). Therefore, precision is prioritized over recall on automated alerts:

| Condition | Edge Decision Status | Field Action |
|---|---|---|
| Disease class AND calibrated prob `>= 0.87` AND YOLO Varroa (`conf >= 0.50`) | `critical_alert` | Immediate dashboard + SMS/notification alert; schedule COLOSS 300-bee alcohol wash |
| Disease class AND calibrated prob `>= 0.87` (no YOLO Varroa) | `disease_alert` | Notify apiarist with Grad-CAM/visual evidence & zero-chemical IPM checklist |
| YOLO Varroa (`conf >= 0.50`) AND classifier prob `>= 0.60` | `varroa_detection_alert` | Flag suspected mite sighting for targeted frame inspection |
| Disease class AND `0.60 <= prob < 0.87` | `borderline_review` | **Suppress alarm**; log image to `uncertain_queue.jsonl` for human review |
| Any class AND calibrated prob `< 0.60` | `uncertain_logged` | Ignore for alerting; save to active-learning queue for local fine-tuning |
| `healthy` AND calibrated prob `>= 0.60` | `healthy` | Log baseline health telemetry |

---

## 4. Scientific Validation & Release Gates

No checkpoint may be promoted to production IoT nodes unless it passes **all** release gates:

| Metric | Release Target | Evaluation Protocol |
|---|---|---|
| **Weighted F1 (Clean)** | `>= 0.96 – 0.98` | Mean ± std across 5 Stratified / Hive-Disjoint folds |
| **Minority-Class F1** | `>= 0.85` | Per-class Precision, Recall, F1 & Support (prevents healthy-class bias) |
| **Disease Precision @ `>= 0.87`** | `>= 0.92` | Evaluated via `evaluate_high_precision_gate()` |
| **Expected Calibration Error (ECE)** | `<= 0.05` | 10-bin ECE after post-hoc Temperature Scaling |
| **Multiclass Brier Score** | Reported & minimized | Verified strictly lower post-calibration (`compute_brier_score`) |
| **Domain-Shift Drop** | `< 5–8%` Weighted F1 drop | Tested under `apply_iot_domain_shift()` (blur `r=1.5`, brightness `0.7x/1.3x`, CMOS noise `σ=0.04`) |
| **Pi 4 INT8 Latency** | `< 200 ms` / image | Benchmarked over 100 consecutive frames on target hardware |

**Mandatory Disclosure:** Visual AI screens colony states, visible *Varroa* mites, DWV, wax moth, SHB, and comb capping. It **cannot** replace confirmatory physical tests (matchstick ropiness / microscopy for AFB/EFB, 300-bee alcohol wash for mite % threshold, or refractometer `<18.5%` moisture testing).

---

## 5. Kenyan & East African Hive Fine-Tuning Protocol (Active Learning)

Public datasets (BeeImage, European *A. m. mellifera/ligustica*) under-represent East African *Apis mellifera scutellata*, darker dryland comb, Kenyan Top-Bar Hives (KTBH), and Kenyan log hives.

1. **Target Local Seed Set:** Collect **200–500 labeled photos** across Kibwezi / Makueni partner apiaries (Langstroth, KTBH, Log) across morning (`07:00–09:00`), midday shade, and dusk (`16:30–18:00`) lighting.
2. **Standardized Capture Protocol:**
   - Distance: `15–25 cm` perpendicular to brood comb or hive entrance.
   - Lighting: Indirect daylight (never direct noon glare or harsh flash on wet nectar).
   - Metadata attached automatically: `hive_id`, `hive_type`, `county`, `ambient_temp_c`, and verified physical inspection ground-truth label.
3. **Hive-Disjoint Fine-Tuning Loop:**
   - Freeze early backbone layers, unfreeze top 2 blocks + classifier head, fine-tune at `lr = 3e-5` with cosine decay, re-fit Temperature Scaling `T` on held-out Kenyan hives, re-quantize to INT8 ONNX, and deploy OTA to edge nodes.

---

## 6. Implemented Codebase Map

- **Calibration, Brier Score & High-Precision Gate:** `ml/beehealth_ai/beehealth/metrics.py`
- **IoT Edge Runner, YOLO Fusion, Domain-Shift & INT8 Quantization:** `ml/beehealth_ai/beehealth/iot_edge_runner.py`
- **IoT Edge Config & YOLO Varroa Config:** `ml/beehealth_ai/configs/iot_edge.yaml`, `ml/beehealth_ai/configs/varroa_yolo.yaml`
- **Dashboard BeeVision UI (7 Scientific Modules, Optical Gate, EN/SW):** `src/components/beeyield/lovable_ai/PhotoTriageView.tsx`
- **On-Device Browser 15-Class Insect Runtime:** `src/lib/beevision-insect-runtime.ts`
- **Automated Scientific Test Suite:** `ml/beehealth_ai/tests/test_beehealth_core.py`
