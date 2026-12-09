# BeeVision v3.0 & Edge Sound Analysis v5.0 — Unified Multimodal IoT Edge PRD

**Status:** Active Engineering Specification (Supersedes v2.1 / Sound v4.1)  
**Target Deployments:** Raspberry Pi 4/5, NVIDIA Jetson Orin Nano, Coral Edge TPU, ESP32-S3 / MCU Audio Nodes (ApiSense), and Browser/Mobile Edge (`BeeVision` Dashboard).

---

## 1. Executive Goal

Deliver a **multimodal, field-hardened apiculture intelligence platform** fusing visual detection, bioacoustic monitoring, brood thermometry, and hive weight telemetry. The system must operate reliably on solar-powered IoT edge nodes and farmer smartphones across East African dryland conditions (35–42°C enclosure heat, dust, harsh midday glare, propolis buildup, and offline/intermittent 3G) while keeping field false alarms below **0.5 alerts per hive per month**.

---

## 2. Six Architectural Gaps Closed in v3.0 / v5.0

1. **Solving the 4-Pixel *Varroa* Trap:** Two-mode visual cascade — Entrance `yolo11n-p2` (stride-4) + `128×128` bee cropper, and Smartphone SAHI `640×640` tiling (`20%` overlap) preserving native mite resolution.
2. **Static INT8 QDQ Quantization for CNNs:** Replaces `quantize_dynamic` (which skips `Conv2d`) with `quantize_static` QDQ calibrated on Kenyan hive frames (`<=1.0%` macro-F1 drop, `<=120 ms` on Pi 4).
3. **Multi-Label Sigmoids (No Class Conflation):** Replaces mutually exclusive Softmax with 8 independent binary sigmoid heads; removes `missing_queen` as a standalone exterior-photo alert (must fuse with Edge Sound v5.0).
4. **Temporal Consensus (`K-of-N`) & Entrance Traffic:** Requires `>= 3 of 5` frame voting or ByteTrack-lite confirmation; unlocks forager flux, pollen-return `%`, and entrance turbulence metrics.
5. **PCEN + Dual-STFT + Circadian/Temp-Conditioned Sound v5.0:** Replaces raw log-Mel with Per-Channel Energy Normalization (PCEN), HNR + Wiener spectral flatness + cicada notch rejection, and 7-day rolling circadian/temp EWMA baselines (`z >= 2.5σ` across `>=3` duty cycles).
6. **Wired Cross-Modal Fusion Engine (`ml/fusion/multimodal_fusion.py`):** Fuses calibrated BeeVision v3.0 + Edge Sound v5.0 + Apisense Brood Temp (`34.5–35.5°C`) + PLIP Weight Scale before firing any field alert, routing cross-modal disagreements to the active-learning queue.

---

## 3. Unified Multimodal Reliability Architecture

| Safeguard Layer | Edge Sound Analysis (v5.0) | BeeVision IoT Edge (v3.0) | Cross-Modal Fusion Engine |
|---|---|---|---|
| **1. Pre-Inference Quality & OOD Gate** | SNR `>= 6 dB`, clipping `<= 2%`, HNR + Spectral Flatness (`< 0.45`), Cicada notch, Bee-VAD | 512px Tenengrad sharpness (`>=60`), glare/shadow clipping (`<=8%`), Bee/Comb OOD Gate | Rejects corrupted modality; falls back cleanly to healthy sensors |
| **2. Leakage-Free Validation** | Leave-One-Apiary-Out + LOHO CV across day/night & seasons | Apiary-Disjoint + Hive-Disjoint 5-Fold CV | Time-aligned multi-hive event holdout |
| **3. Probability Calibration** | Per-class Temperature Scaling (`T`), 10-bin ECE `<= 0.04`, Brier | Per-label Platt / Temperature Scaling, 10-bin ECE `<= 0.04`, Brier | Calibrated log-odds Bayesian fusion |
| **4. Temporal Persistence** | Sustained across `>= 3` consecutive 10-min duty cycles | `K-of-N` voting (`>= 3 of 5` frames) / ByteTrack-lite | Requires multi-sensor corroboration for high-disruption alerts |
| **5. Longitudinal Baseline** | Circadian + Temp-conditioned 7-day rolling EWMA baseline | Brood solidity `%`, pollen-return `%`, mites-per-100-bees | Joint drift scoring (`z >= 2.5σ`) |
| **6. Active Learning & Offline Sync** | Paired 15s audio + 1-tap farmer verification in IndexedDB | `uncertain_queue.jsonl` + cropped ROI verification | Prioritizes **cross-modal disagreement** samples |

---

## 4. Cross-Modal Fusion Policy (`ml/fusion/multimodal_fusion.py`)

| Field Condition | BeeVision v3.0 | Edge Sound v5.0 | Apisense Temp + PLIP Scale | Decision Status |
|---|---|---|---|---|
| **Severe *Varroa* / DWV** | `varroa`/`dwv >= 0.85` AND `>=2` mites across `>=3/5` frames | Optional `300–600 Hz` drift | Optional brood variance `> ±0.8°C` | `critical_varroa_alert` |
| **Queenless Suspected** | Low pollen `<10%` OR `spotty_brood` (`<70%`) | `250–450 Hz` roaring (`>=0.82`, `>=24h`) | Brood temp `<33.5°C` | `queenless_alert` (Audio + Vision OR Temp) |
| **Swarming Precursor** | Entrance bearding / cluster | `350–550 Hz` queen piping (`>=0.85`, `>=2` windows) | Brief `+0.5–1.0°C` spike | `swarm_warning` |
| **Absconding Risk (*A. m. scutellata*)** | Ant/SHB OR forager flux `<40%` | `48h` `300–650 Hz` agitation + dusk fanning | Interior `>=37.5°C` OR `-0.8–2.0 kg/hr` | `absconding_urgent` |
| **Robbing / Predator** | Turbulence/fighting (`>=0.80`) OR wasp/ant | Daytime `600–2000 Hz` bursts (`z >= 3.0σ`) | Weight `< -150 g/hr` | `robbing_critical` |
| **Borderline / Conflict** | `0.55–0.85` OR modality disagreement | Conflicting or `0.55–0.82` | Nominal | `active_learning_queue` |

---

## 5. Implemented Codebase Map

- **Resolution-Normalized Tenengrad Optical Gate & Glare Filter:** `ml/beehealth_ai/beehealth/optical_gate.py` & `src/lib/ceba-image-utils.ts`
- **Multi-Label Calibration & Metrics:** `ml/beehealth_ai/beehealth/metrics.py`
- **SAHI 640×640 Tiling, Static INT8 QDQ, K-of-N Consensus & Thermal Guardrails:** `ml/beehealth_ai/beehealth/iot_edge_runner.py`
- **Edge Sound Analysis v5.0 (PCEN, Dual-STFT, HNR/Flatness/Cicada Gate, Circadian EWMA):** `ml/beesound_ai/beesound/pipeline_v5.py`
- **Cross-Modal Fusion Engine:** `ml/fusion/multimodal_fusion.py`
- **Configs:** `ml/beehealth_ai/configs/iot_edge_v3.yaml`, `ml/beehealth_ai/configs/varroa_yolo_p2.yaml`, `ml/beesound_ai/configs/sound_v5.yaml`
- **Dashboard BeeVision UI & Spray-Safety Interlock:** `src/components/beeyield/lovable_ai/PhotoTriageView.tsx`, `src/lib/beevision-insect-runtime.ts`
- **Automated Multimodal Regression Suite:** `ml/tests/test_multimodal_edge_gates.py`
