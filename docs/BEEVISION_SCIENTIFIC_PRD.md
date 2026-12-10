# BeeVision Scientific Product Requirements Document (PRD-SCI-v3.1)
## Scientific Validation, Apicultural Grounding & Clinical Governance Standard

**Document ID:** `BV-SCI-PRD-v3.1`  
**Status:** Active Scientific & Engineering Specification  
**Scope:** End-to-end scientific rigor for **BeeVision** (computer vision, optical quality gating, small-object *Varroa* & queen detection, brood biometrics, multimodal Bayesian fusion, East African field validation, and apicultural safety).  
**Target Subspecies & Hive Systems:** East African savannah honeybee (*Apis mellifera scutellata*) and cosmopolitan *Apis mellifera* across **Langstroth**, **Kenyan Top-Bar Hives (KTBH)**, and **traditional Log hives** in dryland/tropical climates.

---

## 1. Scientific Mission & Epistemic Boundaries

BeeVision is engineered as a **scientifically validated, non-invasive apicultural screening and decision-support system**—not a black-box consumer photo filter. Every model output, alert threshold, and visual overlay must satisfy two non-negotiable standards:

1. **Biological & Apicultural Validity:** Every prediction must align with peer-reviewed honeybee biology, standardized COLOSS *BEEBOOK* field protocols, and *A. m. scutellata* behavioral ecology (including rapid hygienic uncapping and high absconding sensitivity).
2. **Statistical & Computer Vision Rigor:** Every deployed model must pass leakage-free hive-disjoint cross-validation, post-hoc probability calibration, environmental stress testing, and edge quantization fidelity gates before reaching farmers.

### Mandatory Epistemic Rule (Zero-Fabrication & Clinical Boundary)
- **Screening vs. Diagnosis:** Visual and acoustic models provide **early screening advisories**. They do **not** replace confirmatory physical diagnostics:
  - *Varroa destructor* treatment thresholds require a **300-bee alcohol/soap wash** (Dietemann et al., 2013; HBHC).
  - Foulbrood (AFB/EFB) confirmation requires **matchstick ropiness testing, lateral-flow kits, or microscopy**.
  - Honey harvest readiness requires a **refractometer reading `< 18.5%` moisture**.
- **Zero-Fabrication UI Guarantee:** BeeVision must **never** render synthetic/guessed dots, fabricated sensor values, or uncalibrated confidence bars. Every spatial marker drawn on a hive or comb photo must correspond directly to a real model detection or segmentation output with calibrated probability metadata.

---

## 2. Apicultural & Biological Grounding

### 2.1 East African *Apis mellifera scutellata* Domain Realities
Public honeybee vision datasets (e.g., BeeImage) predominantly feature European *A. m. ligustica* / *A. m. carnica* photographed under studio or temperate conditions. Deploying unadapted European models in East Africa causes systematic failure due to four biological differences:

| Biological / Field Factor | European *A. m. ligustica / carnica* | East African *A. m. scutellata* | Required BeeVision Engineering Control |
|---|---|---|---|
| **Worker & Cell Size** | Larger body; ~5.2–5.4 mm cell pitch | Smaller, darker body; ~4.8–4.9 mm cell pitch | High-res stride-4 P2 head (`YOLO11n-P2`) + SAHI `640×640` tiling (`20%` overlap) |
| **Queen Morphology** | Often marked, bright golden abdomen | Unmarked, darker thorax/abdomen; subtler contrast | Varifocal per-class loss (`queen_bee=12.5`), retinue-preserving augmentation (no destructive copy-paste), asymmetric queen logic |
| **Hygienic Uncapping** | Moderate | Very high (`86.6%–99.6%` damaged brood removal in 24h) | Never label spotty brood as "failing queen" — emit ranked **Colony & Comb Stress Advisory** |
| **Absconding Sensitivity** | Low | High — frequent colony abandonment under heat, pests, dearth, or excessive hive opening (McNally & Schneider, 1992) | Strict **< 0.5 false alarms / hive / month** ceiling; multi-sensor corroboration before recommending brood-nest opening |

### 2.2 Peer-Reviewed Apicultural Protocols Mapped to BeeVision Features

1. ***Varroa destructor* & Infestation Level Estimation (ILE)**
   - **Biological Basis:** During brood rearing, 70%–85% of *Varroa* mites reproduce inside capped brood cells rather than on adult bees (Rosenkranz et al., 2010). Seeing phoretic mites visually therefore indicates an already elevated colony load.
   - **Computer Vision Physics:** Downsizing a 25 cm comb photo to `640×640` shrinks a `1.5 mm` mite to `3–5 px`, causing stride-8 detectors to miss mites or confuse them with dark propolis specks. Following Schurischuster et al. (2018) and Bjerge et al. (2019), BeeVision separates **bee localization** from **native-resolution (`128×128 px`) bee-level parasite classification** and uses **ByteTrack-lite majority-vote tracking** across 5-second bursts so each unique bee is counted once (standardized as **visual phoretic mites per 100 tracked bees** with 95% Wilson confidence intervals).
   - **Confirmatory Protocol:** Alerts instruct the beekeeper to run a **300-bee alcohol/soap wash** (`< 2%` acceptable, `2%–3%` caution, `> 3%` colony loss risk).

2. **Brood Pattern Solidity & Queen Status (No False Requeening)**
   - **Biological Basis:** Controlled queen-swap experiments by Lee et al. (2019) demonstrated that comb environment—not queen genetics alone—drives spotty brood: queens moved from "good-brood" into "poor-brood" hives immediately produced `8.0 ± 10.9` fewer sealed cells (`p < 0.01`). Image-based percent-brood evaluation achieved `R² = 0.90` correlation with manual 100-cell rhombus counts.
   - **BeeVision Rule:**
     - Compute quantitative **Brood Solidity (%)** = $\frac{\text{capped\_worker\_brood}}{\text{capped\_worker\_brood} + \text{empty\_cells\_within\_brood\_arc}} \times 100$.
     - When Brood Solidity `< 75%`, emit a **Colony & Comb Stress Advisory** ranking five scientific hypotheses: (1) hygienic *Varroa* uncapping, (2) chilled/starved brood, (3) chalkbrood/EFB/AFB, (4) aged/contaminated comb wax, and (5) queen mating failure (only escalated if corroborated by `≥ 24h` acoustic roaring + `≥ 48h` brood thermoregulation collapse).
   - **Asymmetric Visual Queen Rule:**
     - `queen_confirmed_visual` (`quality ≥ 0.65`, `P ≥ 0.78`) sets a **7-day (`604,800 s`) suppression window** against acoustic `QUEENLESS_ALERT` false positives.
     - `not_visible_in_frame` is **strictly neutral** (never lowers queenright probability).
     - `queen_cell_count ≥ 1` contributes a **5-day decayed Bayesian swarm-risk weight** to both Prime Swarm and Cast Swarm fusion pools.

3. **Colony Population Estimation (Liebefeld Standard)**
   - Visible worker/drone counts and comb-coverage percentage are calibrated against the **Liebefeld estimation method** (Imdorf et al., 1987) to output bounded colony-strength intervals rather than fragile exact counts on occluded frames.

4. **Multimodal Bioacoustic & Thermo-Gravimetric Corroboration**
   - **Prime Swarming vs. Cast Swarming:**
     - *Prime swarm lift-off* (Ferrari et al., 2008): `110/300 Hz` broadening shifting into `500–600 Hz` wing-warming + sharp `≥ 1.5°C` brood temperature drop from a `≥ 34.5°C` peak (`SWARM_URGENT`, hours to 48h lead time).
     - *Cast swarm / afterswarm* (Michelsen et al., 1986; Bencsik et al., 2020): pulsed virgin queen tooting (`350–500 Hz`) + quacking (`200–350 Hz`) occurring *after* prime swarm exit (`CAST_SWARM_ALERT`, 24–72h lead time).
   - **Brood Thermoregulation & Weight Phenology** (Meikle et al., 2008, 2016, 2018):
     - 25-hour centered running weight average yields **WCRAW** (g/day) and 3-day diurnal foraging sine amplitude **Wa** (kg).
     - Brood **Thermoregulation Index** $\text{TI} = 1 - \frac{T_{a,\text{int}}}{T_{a,\text{ext}}}$ (guarded against flat ambient days where $T_{a,\text{ext}} < 1.5^\circ\text{C}$) and brood mass proxy $\exp(4.122 - 0.0134 \cdot T_{a,\text{int}})$.
   - **Dual-Pathway *A. m. scutellata* Absconding:**
     - *Pathway A (Seasonal Dearth):* `≥ 14` consecutive negative WCRAW days + `≥ 2` corroborators (falling `TI < 0.72`, forager flux `< 40%` of baseline, or `≥ 48h` `300–650 Hz` restlessness).
     - *Pathway B (Acute Disturbance):* Ant/SHB/wasp intrusion (`P ≥ 0.80`) OR lethal brood heat (`≥ 37.5°C`) + `600–2,000 Hz` agitation.

5. **Beneficial Pollinator Spray-Safety Interlock**
   - In crop/forage pest screening (`beevision-insect-runtime.ts`), detecting *Apis mellifera* or stingless bees (*Meliponini*) at calibrated probability `≥ 0.45` triggers an immediate **Do Not Spray / Pollinators Active** lock banner to prevent accidental pesticide kills (asymmetric safety floor prioritizing `≥ 97%` pollinator recall).

---

## 3. End-to-End Scientific System Architecture

```mermaid
flowchart TD
    A["Input Frame (Smartphone Comb / Fixed Entrance Burst)"] --> B["Stage 0: PRD-01 Optical & Bee/Comb OOD Gate (512px Tenengrad, Glare/Shadow, 64x64 Michelson, OOD)"]
    B -- "Rejected" --> R["Block Inference + Localized EN/SW Farmer Coaching (HTTP 422)"]
    B -- "Optimal / Fair (quality_score q)" --> C{"Capture Mode"}
    C -- "Mode A: Entrance Burst (5-10 FPS)" --> D["Stage 1: YOLO11n-P2 (stride-4) -> Top-K 128x128 Native Cropper -> MobileNetV3-Small Micro-Classifier -> ByteTrack-lite ILE"]
    C -- "Mode B: Smartphone Comb" --> E["SAHI 640x640 (20% overlap) -> 8-Class Multi-Label Sigmoids + UNet-MobileNetV3 Brood Solidity + Queen/Queen-Cell Spotter"]
    D --> F["Post-Hoc Calibrated Probabilities (Temperature Scaling T, 10-bin ECE <= 0.04)"]
    E --> F
    G["Edge Sound v5.0 (PCEN, ACI/ADI, Noise/Cicada Gate, Circadian EWMA)"] --> H["PRD-05 Multimodal Bayesian Log-Odds Fusion Engine"]
    I["ApiSense Brood Temp (TI, Ferrari Drop) + PLIP Weight (WCRAW, Wa)"] --> H
    F --> H
    H -- "Corroborated Alert" --> J["Actionable Alert + Mandatory Clinical Disclosure"]
    H -- "Single-Sensor Only" --> K["Silent Watch List (No SMS)"]
    H -- "Borderline (0.50-0.85) or Disagreement" --> L["Active Learning Queue (uncertain_queue.jsonl / IndexedDB) -> 1-Tap Farmer Verification"]
```

### 3.1 Multi-Label Pathology Taxonomy (No Class Conflation)
Replaces mutually exclusive 6-class Softmax heads (which cannot represent co-occurring *Varroa* + Small Hive Beetle + ants) with **8 independent calibrated binary sigmoids** trained with **Focal Loss + fold-isolated positive weights**:
1. `varroa_visible`
2. `dwv_visible`
3. `small_hive_beetle`
4. `ant_intrusion`
5. `wax_moth`
6. `robbing_behavior`
7. `brood_anomaly`
8. `heat_bearding`

*(Standalone `missing_queen` is explicitly prohibited as a single-photo vision output.)*

---

## 4. Leakage-Free Experimental & Field Validation Protocol

### 4.1 Zero-Leakage Data Splitting (PRD-06)
Random frame-level splits leak identical comb textures and hive resonant frequencies across train and validation sets, artificially inflating lab metrics. BeeVision enforces:
- **Apiary-Disjoint & Leave-One-Hive-Out (LOHO) 5-Fold CV** for all vision, audio, and multimodal models.
- **Strict Calibration Isolation:** Zero images or audio clips from any validation hive may appear in training folds, Temperature Scaling calibration splits, or Static INT8 QDQ calibration subsets (`verify_split_disjointness` hard-blocks training on any `hive_id` overlap).

### 4.2 Probability Calibration & Proper Scoring Rules
Raw deep-network logits are systematically overconfident under field shift. Every model release must:
1. Fit per-class **Temperature Scaling ($T$)** or Platt Scaling strictly on held-out calibration hives.
2. Pass **10-bin Expected Calibration Error (`ECE ≤ 0.04`)**.
3. Demonstrate **strictly lower Brier Score** post-calibration relative to raw uncalibrated probabilities.

### 4.3 Paired Kenyan Field Ground-Truth Study (Kibwezi / Makueni Protocol)
To prove external validity beyond public European datasets, BeeVision requires a paired field validation cohort:
- **Sample Size:** `≥ 500` paired multimodal inspection sessions across **Langstroth, KTBH, and Log hives**.
- **Environmental Stratification:** Stratified across **dawn (`06:30–08:30`)**, **shaded noon**, and **dusk (`16:30–18:00`)**, covering dryland dust, glare, and partial shade.
- **Paired Modalities per Session:** Full comb photos (both sides of ≥ 2 brood frames) + 5-second entrance burst + 15-second ApiSense I2S audio + 24h ApiSense brood/ambient temperature + PLIP scale weight series.
- **Blind Physical Ground Truth (COLOSS *BEEBOOK*):**
  1. 300-bee alcohol/soap wash (exact mites per 100 bees).
  2. Manual 100-cell rhombus brood solidity count.
  3. Direct queen sighting & fresh day-old upright egg verification.
  4. Physical pest tally (SHB, wax moth larvae/webbing, ant trails, wasp predation).
  5. Liebefeld comb-coverage score.

### 4.4 Synthetic Environmental Stress & Edge Quantization Fidelity
- **Vision Domain-Shift Stress Suite (`apply_iot_domain_shift`):** Evaluates degradation under Gaussian/motion blur (`r = 1.5`), exposure shift (`0.65×` / `1.35×`), CMOS noise (`σ = 0.04`), JPEG compression (`quality = 55`), and synthetic midday glare patches.
- **Audio Domain-Shift Stress Suite (`mix_audio_snr`):** Additive mixing of recorded East African wind, rain-on-mabati (corrugated iron), and cicada choruses at `0, 3, 6, 10 dB` SNR.
- **Static INT8 QDQ Sensitivity Guard (`quantize_static_int8.py`):** Replaces dynamic INT8 (which skips `Conv2d` layers) with Static INT8 QDQ calibrated on `300–500` hive-disjoint Kenyan frames; enforces `≤ 1.0%` Macro-F1 drop and `≤ 0.008` ECE shift (automatically protecting stem/P2/DFL heads in FP16/FP32 or triggering QAT if exceeded).

---

## 5. Unified Quantitative Release Gates

No BeeVision or Edge Sound model checkpoint may be promoted to fleet production unless **every** applicable gate passes:

| Domain | Metric | Release Gate Target | Scientific / Operational Rationale | Verification Module |
|---|---|---|---|---|
| **PRD-01 Optical Gate** | Blur / Glare / OOD Rejection | `Optimal ≥ 60` Tenengrad, `≤ 8%` clip, `OOD ≥ 0.75` | Blocks corrupted dryland frames before ML inference | `ml/beehealth_ai/beehealth/optical_gate.py` |
| **PRD-02 *Varroa* ILE** | Individual-Bee *Varroa* F1 | `≥ 0.90` on held-out Kenyan tracks | Matches/exceeds Bjerge et al. (2019) `91%` benchmark | `ml/beehealth_ai/beehealth/iot_edge_runner.py` |
| **PRD-02 Alert Gate** | Automated *Varroa* Precision | `≥ 0.92` at confirmed `≥ 3/5` bursts | Prevents false treatment costs & hive disturbance | `ml/beehealth_ai/beehealth/validation_al.py` |
| **PRD-02 Queen Spotter** | `queen_bee` Precision / Recall | Precision `≥ 0.90`, Recall `≥ 0.80` | Prevents false 7-day queenright suppression | `ml/beehealth_ai/scripts/train_yolo_p2_focal.py` |
| **PRD-02 Small Pests** | SHB / Ant / Wasp mAP@50 | `≥ 0.82` mean mAP@50 | Resolves 1.5–4 mm pests via stride-4 P2 head | `ml/beehealth_ai/scripts/train_yolo_p2_focal.py` |
| **PRD-02 Brood Biometrics** | Brood Solidity MAE | `≤ 4.0%` vs. manual 100-cell count | Matches Lee et al. (2019) `R² = 0.90` benchmark | `ml/beehealth_ai/beehealth/bv_det_v3.py` |
| **PRD-02 Pollinator Safety** | *Apis* / *Meliponini* Recall | `≥ 97.0%` (`≥ 0.45` interlock floor) | Prevents accidental pesticide pollinator kills | `src/lib/beevision-insect-runtime.ts` |
| **PRD-03 Quantization** | Static INT8 Fidelity | Macro-F1 drop `≤ 1.0%`, ECE shift `≤ 0.008` | Guarantees edge compression preserves calibration | `ml/beehealth_ai/scripts/quantize_static_int8.py` |
| **PRD-03 Edge Runtime** | Pi 4 Latency & Solar Draw | `p95 ≤ 150 ms` (50°C soak), `≤ 2.5 W` avg | 72h cloudy LiFePO4 autonomy in Kibwezi heat | `ml/beehealth_ai/beehealth/ota_manager.py` |
| **PRD-04 Acoustics** | 6-State LOAO Macro-F1 | `≥ 0.90`, noise FAR `≤ 2.0%` @ `3 dB` SNR | Robust against mabati rain, wind, and cicadas | `ml/beesound_ai/beesound/pipeline_v5.py` |
| **PRD-05 Fusion** | Field False Alarm Ceiling | `< 0.5` false alerts / hive / month | Prevents farmer fatigue & *scutellata* absconding | `ml/fusion/multimodal_fusion.py` |
| **PRD-06 Calibration** | Proper Scoring Rules | 10-bin `ECE ≤ 0.04` & Brier strictly lower | Calibrated probabilities required for Bayesian fusion | `ml/beehealth_ai/beehealth/validation_al.py` |

---

## 6. Continuous Active Learning & Safe Fleet Governance

1. **Cross-Modal Disagreement Queue:** Any event with calibrated probability in `[0.50, 0.85]` or cross-modal disagreement (`≥ 0.35`) is suppressed from farmer SMS and logged to `uncertain_queue.jsonl` / offline IndexedDB.
2. **1-Tap Offline Ground-Truth Verification:** During routine inspections, farmers verify queued crops/clips with one tap (`Confirmed` / `False Alarm` / `Unsure`), syncing opportunistically over 3G/Wi-Fi.
3. **Atomic Cryptographic OTA & Shadow Canary Rollout:** Every updated checkpoint bundles weights, Temperature Scaling $T$, optical thresholds, and config into a SHA-256 signed `model_manifest.json`, deploying first to a **10% canary hive cohort in 7-day shadow mode** (SMS suppressed) with automatic rollback to `N-1` if `p95 latency > 250 ms`, `RAM > 75%`, or alert rate spikes `≥ 3×`.
4. **Mandatory Clinical Governance Disclosure:** Displayed verbatim on every diagnostic report and SMS advisory:
   > *"Screening alert only: BeeVision and Edge Sound do not replace confirmatory physical diagnostics (COLOSS 300-bee alcohol/soap wash for Varroa treatment thresholds, matchstick ropiness/microscopy for AFB/EFB, or refractometer <18.5% honey moisture testing)."*

---

## 7. Peer-Reviewed Scientific References

1. **Dietemann, V., Nazzi, F., Martin, S. J., et al. (2013).** *Standard methods for Varroa research.* Journal of Apicultural Research (COLOSS *BEEBOOK*), 52(1), 1–54.
2. **Rosenkranz, P., Aumeier, P., & Ziegelmann, B. (2010).** *Biology and control of Varroa destructor.* Journal of Invertebrate Pathology, 103, S96–S119.
3. **Lee, K. V., Goblirsch, M., McDermott, E., Tarpy, D. R., & Spivak, M. (2019).** *Is the brood pattern within a honey bee colony a reliable indicator of queen quality?* Insects, 10(1), 12.
4. **Schurischuster, S., Zambanini, S., Kampel, M., & Lamp, B. (2018).** *Sensor study for monitoring Varroa mites on honey bees (Apis mellifera).* Visual Observation and Analysis of Vertebrate and Insect Behavior (VAIB / ICPR).
5. **Bjerge, K., Frigaard, C. E., Mikkelsen, P. H., Nielsen, T. H., Misbih, M., & Kryger, P. (2019).** *A computer vision system to monitor the infestation level of Varroa destructor in a honeybee colony.* Computers and Electronics in Agriculture, 164, 104898.
6. **Ferrari, S., Silva, M., Guarino, M., & Berckmans, D. (2008).** *Monitoring of swarming sounds in bee hives for early detection of the swarming period.* Computers and Electronics in Agriculture, 64(1), 72–77.
7. **Michelsen, A., Kirchner, W. H., Andersen, B. B., & Lindauer, M. (1986).** *The tooting and quacking vibration signals of honeybee queens: a quantitative analysis.* Journal of Comparative Physiology A, 158, 605–611.
8. **Meikle, W. G., Rector, B. G., Mercadier, G., & Holst, N. (2008).** *Within-day variation in continuous hive weight data as a measure of honey bee colony activity.* Apidologie, 39(6), 694–707. (Extended in Meikle et al., 2016, 2018 on brood thermoregulation and continuous weight detrending.)
9. **McNally, L. C., & Schneider, S. S. (1992).** *Seasonal cycles of growth, development and movement of the African honey bee, Apis mellifera scutellata, in Africa.* Insectes Sociaux, 39, 167–179.
10. **Imdorf, A., Buehlmann, G., Gerig, L., Kilchenmann, V., & Wille, H. (1987).** *Überprüfung der Schätzmethode zur Ermittlung der Brutfläche und der Anzahl Arbeiterinnen in freifliegenden Bienenvölkern* (The Liebefeld Method). Apidologie, 18(2), 137–146.
11. **Zhang, H., Wang, Y., Dayoub, F., & Sünderhauf, N. (2021).** *VarifocalNet: An IoU-aware Dense Object Detector.* IEEE/CVF CVPR.
