# BeeVision v3.1, Edge Sound v5.0 & Hive-Air Bio-Telemetry — Scientific Multimodal IoT Edge Specification (PRD-05)

**Document ID:** `BEEYIELD-PRD-05-v3.1`  
**Status:** Active Scientific & Engineering Specification (Supersedes v2.1 / Sound v4.1)  
**Target Edge Hardware:** Raspberry Pi 4/5, NVIDIA Jetson Orin Nano, Coral Edge TPU, ESP32-S3 / ApiSense In-Hive Nodes, and Browser/Mobile Edge (`BeeVision` & `BeeSound` Dashboard).  
**Primary Field Domain:** East African Dryland Apiculture (*Apis mellifera scutellata*; Langstroth & Kenyan Top-Bar Hives / KTBH; Makueni / Kibwezi, Kenya; ambient 35–42 °C, dust, high solar glare, propolis occlusion, intermittent 3G).

---

## 1. Scientific Objective & Production Release SLAs

Design, validate, and deploy a **leakage-free, calibrated, multimodal apicultural diagnostic system** fusing four orthogonal biological sensing streams:

1. **Optical / Computer Vision (`BeeVision v3.1`):** Entrance micro-crop Varroa/DWV/pollen detection + smartphone SAHI comb/brood/queen/queen-cell inspection.
2. **Bioacoustics (`Edge Sound v5.0`):** In-hive PCEN + Dual-STFT wingbeat, piping, roaring, and fanning detection.
3. **Hive-Air Chemistry & Brood Thermometry (`ApiSense`):** Brood core Thermoregulation Index ($TI$), lower daily thermal quantiles ($T_{P5}, T_{P10}, T_{P25}$), relative humidity ($H_{P90}$), and BME688 VOC / oxidizing-gas resistance.
4. **Gravimetric Phenology (`PLIP Scale`):** Continuous hive mass, 25-hour detrended diurnal foraging amplitude ($W_A$), daily weight change rate ($W_{\text{CRAW}}$), and sudden biomass exodus detection.

### Quantitative Production Release Gates (30-Day Makueni Shadow Pilot SLA)

| Metric | Production Gate | Rationale |
| :--- | :---: | :--- |
| **False Urgent SMS Rate** | $\le 0.5\text{ SMS / hive / month}$ | Prevents alert fatigue and unnecessary midday brood-nest openings (*A. m. scutellata* absconding risk) |
| **Calibration Error ($\mathrm{ECE}_{10}$)** | $\le 0.04$ (hard cap $\le 0.05$) | Guarantees trustworthy posterior probabilities for automated escalation |
| **Disease Precision at Operating Threshold** | $\ge 0.92$ (target $\ge 0.95$) | Prioritizes `UNCERTAIN_NO_ALERT` over false-positive chemical treatment recommendations |
| **IoT Domain-Shift Weighted-F1 Drop** | $\le 2.0\%$ under synthetic blur + noise + JPEG | Ensures robustness on low-cost hive cameras |
| **Edge Inference Latency (Pi 4/5 CPU)** | $\le 120\text{ ms}$ (INT8 QDQ / ONNX) | Sustains burst entrance tracking without SoC thermal throttling ($< 75^\circ\text{C}$) |
| **Hive / Apiary Leakage** | **0.0%** group overlap across train/val/test | Eliminates cage/hive/background memorization |

---

## 2. Mathematical Foundations by Modality

### 2.1 Optical Quality Gate & Multi-Scale Detection (`BeeVision v3.1`)

#### Resolution-Normalized Tenengrad Optical Gate
Before any neural network executes, each frame $I$ is resized to a canonical $512 \times 512$ luminance grid $L$ to make focus scoring invariant to sensor resolution. Sharpness is measured via Sobel gradient energy:

$$
\mathcal{T}(L) = \frac{1}{|\Omega|} \sum_{(x,y) \in \Omega} \left( G_x(x,y)^2 + G_y(x,y)^2 \right)
$$

Frames are rejected (`Rejected` tier; automated alerts suppressed) if $\mathcal{T}(L) < 60$, specular glare fraction $P(L > 248) > 8\%$, or deep-shadow clipping $P(L < 12) > 35\%$.

#### Solving the 4-Pixel *Varroa destructor* Trap
A phoretic *Varroa* mite measures $\approx 1.1 \times 1.6\text{ mm}$. On a full $40\text{ cm}$ Langstroth frame resized directly to $640 \times 640$, a mite collapses to $\le 3\text{ px}$ and vanishes below CNN receptive-field limits. BeeVision uses a dual-mode cascade:
- **Mode A (Entrance Node):** Stride-4 `yolo11n-p2` / `yolov8n` detector + $128 \times 128$ bee-thorax micro-cropper + `K-of-N` temporal consensus ($\ge 3$ of $5$ frames) or ByteTrack-lite unique-bee tracking to compute **Infestation Level Estimate (ILE)** in mites per 100 bees.
- **Mode B (Smartphone Comb Inspection):** Sliced Aided Hyper Inference (SAHI) with $640 \times 640$ tiles and $20\%$ overlap, preserving native pixel density across the full brood frame.

#### Multi-Label Independent Sigmoid Heads & Focal Loss
Because a single colony frequently exhibits co-infections (*Varroa* + Deformed Wing Virus + Small Hive Beetle), mutually exclusive Softmax is replaced by $C$ independent binary sigmoid heads trained with class-weighted Focal Loss ($\gamma = 1.5$, label smoothing $\epsilon = 0.05$):

$$
\mathcal{L}_{\text{focal}}(p_t) = -\alpha_c (1 - p_t)^\gamma \log(p_t)
$$

---

### 2.2 Bioacoustic Signal Processing (`Edge Sound v5.0`)

1. **Per-Channel Energy Normalization (PCEN):** Replaces static log-Mel spectrograms with adaptive AGC gain control across 64 Mel bands ($100\text{ Hz} - 8\text{ kHz}$), suppressing microphone-distance gain variance and ambient wind drift:
   $$
   \mathrm{PCEN}(t, f) = \left( \frac{E(t, f)}{(\varepsilon + M(t, f))^\alpha} + \delta \right)^r - \delta^r
   $$
   where $M(t, f)$ is an exponential moving average of Mel energy $E(t, f)$.
2. **Dual-STFT + Non-Bee Environmental Rejection:** Combines high-frequency-resolution STFT ($N_{\text{FFT}} = 2048$ for queen piping $350 - 550\text{ Hz}$ and queenless roaring $250 - 450\text{ Hz}$) with short-window STFT ($N_{\text{FFT}} = 512$ for robbing/guard-bee impulses). Pre-inference acoustic gate enforces $\mathrm{SNR} \ge 6\text{ dB}$, clipping $\le 2\%$, Wiener spectral flatness $< 0.45$, cicada high-frequency notch rejection, and a TBON-trained Bee-vs-Non-Bee classifier.
3. **Circadian & Temperature-Conditioned EWMA Drift:** Each hive maintains a 7-day rolling baseline bucketed by local hour $h \in \{0,\dots,23\}$ and ambient temperature band. Acoustic anomalies require sustained deviation $z_t = (x_t - \mu_{h,T}) / \sigma_{h,T} \ge 2.5\sigma$ across $\ge 3$ consecutive 10-minute duty cycles.

---

### 2.3 Hive-Air Chemistry & Brood Thermometry (`ApiSense` — Stasiowska et al., *Sensors* 2026)

Grounded in **Stasiowska et al. (*Sensors* 2026, DOI: `10.3390/s26227162`)**, which demonstrated laboratory Chalkbrood exposure detection at **Macro-F1 = 0.961** (baseline 0.333) and Nosemosis detection at **Macro-F1 = 0.762** (**AUC = 0.962** in full colonies; validated in a 2026 French partner apiary via longitudinal qPCR):

1. **Lower Daily Brood Temperature Quantiles ($T_{P5}, T_{P10}, T_{P25}$):** Chalkbrood (*Ascosphaera apis*) proliferates under chilled brood windows. Rather than relying solely on daily mean temperature, BeeYield computes rolling 24-hour $5\text{th}$, $10\text{th}$, and $25\text{th}$ percentiles alongside $90\text{th}$-percentile relative humidity ($H_{P90}$) and interquartile thermal spread ($\mathrm{IQR}_T = T_{P75} - T_{P25}$).
2. **Hive-Air VOC & Gas-Resistance Z-Scores:** Continuous BME688 gas resistance $R_g(t)$ (in $\Omega$, inversely related to VOC/oxidizing-gas concentration) and VOC index $V(t)$ are standardized against each hive's personal 14-day healthy baseline:
   $$
   z_{\text{gas}} = \frac{\mu_{R_g} - \bar{R}_g}{\sigma_{R_g}}, \qquad z_{\text{voc}} = \frac{\bar{V} - \mu_V}{\sigma_V}
   $$
3. **Colony-Strength Confounder Control:** Because Nosema-infected colonies experience accelerated bee loss—which itself alters nest microclimate and gas exchange—Nosema air risk is confidence-conditioned on colony strength $S \in [0.35, 1.0]$ (derived from hive weight $W / 22\text{ kg}$ or entrance traffic $\text{bees/min} / 30$):
   $$
   P_{\text{Nosema}}^{\text{adj}} = P_{\text{Nosema}}^{\text{raw}} \cdot (0.55 + 0.45 \cdot S)
   $$
4. **Brood Thermoregulation Index ($TI$):** Measures active brood-nest thermal buffering against diurnal ambient swings:
   $$
   TI = 1 - \frac{\mathrm{std}(T_{\text{internal}})}{\max(\mathrm{std}(T_{\text{external}}),\, 1.0)}
   $$
   Healthy brood-rearing colonies maintain $T_{\text{brood}} \in [34.5, 35.5]^\circ\text{C}$ and $TI \ge 0.85$; sustained $TI < 0.65$ ($\ge 48\text{ h}$) indicates a brood break or queenlessness.
5. **7-Day Trajectory & Confirmed Recovery State Machine:**
   - `ESCALATING_ALERT`: $\ge 2$ consecutive days above alert threshold (eliminates single-day transient false positives).
   - `RECOVERING`: Post-alert downward trend below threshold.
   - `CONFIRMED_RECOVERY`: Post-alert signal remains below $0.75 \times \tau_{\text{alert}}$ for $\ge 72\text{ h}$ (3 consecutive days), mirroring the Solu'Nature qPCR-confirmed recovery trajectory so farmers avoid unnecessary repeat treatments.

---

### 2.4 Gravimetric Weight Phenology (`PLIP Scale` — Meikle et al., 2008, 2018)

From hourly hive weight $W(t)$, BeeYield computes a 25-hour centered moving average $\bar{W}_{25}(t)$ to isolate:
- **Daily Weight Change Rate ($W_{\text{CRAW}}$):** Net nectar gain vs. dearth (g/day).
- **Diurnal Foraging Amplitude ($W_A$, $R^2$):** Amplitude and goodness-of-fit of a 24-hour sinusoidal fit to $W(t) - \bar{W}_{25}(t)$, quantifying daily forager departure/return mass.
- **Sudden Biomass Exodus:** Rapid mass drop $\Delta W_{60\text{m}} \le -0.8\text{ kg/hr}$ (swarming/absconding) or $-150\text{ g/hr}$ daytime loss (robbing).

---

### 2.5 Calibration, Bayesian Log-Odds Fusion & Asymmetric Evidence Rules (`PRD-05 v3.1`)

#### Post-Hoc Temperature Scaling & Uncertainty Gate
Raw classifier logits $\mathbf{z}$ are calibrated on out-of-fold validation data by minimizing negative log-likelihood over a scalar temperature $T > 0$:

$$
\hat{p}_k = \frac{\exp(z_k / T)}{\sum_j \exp(z_j / T)}, \qquad
\mathrm{ECE}_{10} = \sum_{m=1}^{10} \frac{|B_m|}{N} \left| \mathrm{acc}(B_m) - \mathrm{conf}(B_m) \right|
$$

Operating thresholds $\tau_c$ are selected on the validation Precision-Recall curve to guarantee $\mathrm{Precision}_c \ge 0.92$ for every disease class. Any prediction with $\max_k \hat{p}_k < \max(\tau_{\text{unc}}, \tau_{\hat{c}})$ returns `UNCERTAIN_NO_ALERT` and queues the sample for human-in-the-loop verification.

#### Quality-Weighted Bayesian Log-Odds Fusion
Given prior log-odds $L_0 = \log \frac{\pi}{1 - \pi}$ and $M$ active modalities with calibrated probabilities $p_m$ and quality weights $q_m \in [0, 1]$:

$$
L_{\text{fused}} = L_0 + \sum_{m=1}^{M} w_m q_m \log \frac{\mathrm{clip}(p_m, \varepsilon, 1 - \varepsilon)}{1 - \mathrm{clip}(p_m, \varepsilon, 1 - \varepsilon)}, \qquad
P_{\text{fused}} = \sigma(L_{\text{fused}})
$$

#### PRD-05 v3.1 Asymmetric Visual Queen & Queen-Cell Rules
1. **Asymmetric 7-Day Visual Queen Suppression (`QUEEN_CONFIRMED_SUPPRESSION_S = 7d`):**
   - Visually confirming a laying queen (`queen_confirmed_visual`) anchors `last_queen_confirmed_epoch_s`.
   - For the next **7 days**, acoustic queenless roaring alone stays `HEALTHY` (and routes the clip silently to active learning to retrain against false positives); even roaring + $TI < 0.65$ is capped at silent `WATCH_LIST` rather than firing `QUEENLESS_ALERT`. After Day 7, corroborated roaring + low $TI$ resumes `QUEENLESS_ALERT`.
   - Conversely, `not_visible_in_frame` on a single comb photo is **strictly neutral**: it never triggers queenless alerts, never suppresses corroborated alerts, and never erases a prior 7-day confirmation.
2. **5-Day Queen-Cell Swarm Persistence (`QUEEN_CELL_SWARM_WINDOW_S = 5d`):**
   - Spotting $\ge 2$ queen cells alone logs silent `WATCH_LIST` (no SMS) and persists for 5 days.
   - Within that 5-day window, persisted queen cells strictly lift the Bayesian posterior and corroborate prime-swarm $500 - 600\text{ Hz}$ surges ($\ge 0.75$) into `SWARM_URGENT` and first-window virgin-queen tooting/quacking ($\ge 0.78$) into `CAST_SWARM_ALERT`.

---

## 3. Cross-Modal Escalation Policy Matrix

| Condition | BeeVision v3.1 | Edge Sound v5.0 | ApiSense + PLIP Scale | Decision & Severity |
| :--- | :--- | :--- | :--- | :--- |
| **Severe *Varroa* / DWV** | `varroa`/`dwv` $\ge 0.85$ AND $\ge 2$ mites across $\ge 3/5$ frames | Optional $300 - 600\text{ Hz}$ stress drift | Optional brood variance $> \pm 0.8^\circ\text{C}$ | `VARROA_ACTION` (`URGENT_SMS`) |
| **Queenless Suspected** | No active 7d `queen_confirmed_visual` anchor | $250 - 450\text{ Hz}$ roaring ($\ge 0.82$, $\ge 24\text{ h}$) | $TI < 0.65$ ($\ge 48\text{ h}$) or brood $< 33.5^\circ\text{C}$ | `QUEENLESS_ALERT` (suppressed to `WATCH_LIST` inside 7d visual anchor) |
| **Prime Swarm Imminent** | $\ge 2$ queen cells (persisted 5d) OR entrance bearding | $500 - 600\text{ Hz}$ surge ($\ge 0.75$ w/ cells) | Brief $+0.5 - 1.0^\circ\text{C}$ spike / mass drop | `SWARM_URGENT` (`URGENT_SMS`) |
| **Cast Swarm (Virgin Piping)** | $\ge 2$ queen cells (persisted 5d) | Tooting/quacking ($\ge 0.78$ w/ cells, else $\ge 2$ windows) | Nominal | `CAST_SWARM_ALERT` (`URGENT_SMS`) |
| **Chalkbrood / Nosemosis** | Optional mummies / dysentery spotting | Optional stress shift | $T_{P10} < 32.5^\circ\text{C}$, $H_{P90} > 70\%$, VOC/Gas $z > 1.5$ ($\ge 2\text{ d}$) | `ESCALATING_ALERT` $\to$ `CONFIRMED_RECOVERY` (72h clear) |
| **Absconding (*A. m. scutellata*)** | Ant/SHB OR forager flux $< 40\%$ | $48\text{ h}$ $300 - 650\text{ Hz}$ agitation + dusk fanning | Interior $\ge 37.5^\circ\text{C}$ OR $\Delta W \le -0.8\text{ kg/hr}$ | `ABSCONDING_URGENT` (`CRITICAL_SMS`) |
| **Robbing / Predator** | Fighting/turbulence ($\ge 0.80$) OR wasp/ant | Daytime $600 - 2000\text{ Hz}$ bursts ($z \ge 3.0\sigma$) | Weight $< -150\text{ g/hr}$ | `ROBBING_CRITICAL` (`CRITICAL_SMS`) |
| **Borderline / Disagreement** | Conf $< \tau_c$ OR modality conflict | Conflicting or $0.55 - 0.82$ | Nominal | `UNCERTAIN_NO_ALERT` / `ACTIVE_LEARNING` |

---

## 4. Statistical Validation & UbiLab Active-Learning Protocol

Model evaluation and field dataset curation follow a two-sided **UbiLab Citizen-Science Architecture** (`supabase/migrations/20261209180000_field_validation_ubilab_pipeline.sql` + `services/ml-api/training/sanitize_and_split.py`):

1. **Strict Ground-Truth Provenance:** Training labels in `public.vision_ground_truth` and `public.acoustic_ground_truth` **must** originate from independent diagnostics (`300_bee_wash`, `qpcr`, `microscopy`, `frame_inspection`, `expert_review`). Shadow model predictions are stored in separate columns for error analysis and are **never** promoted to ground-truth labels.
2. **Automated Sanitizer & PII Redaction:** Strips farmer PII (`farmer_name`, `phone`, `email`, exact GPS), removes EXIF geolocation, rejects blurry frames (Laplacian sharpness $< 25.0$), and rejects clipped/low-SNR audio.
3. **Zero-Leakage Group-Disjoint Splitting:** Enforces `GroupShuffleSplit` / Leave-One-Hive-Out (LOHO) / Leave-One-Apiary-Out (LOAO) on `hive_id` and `apiary_id` with programmatic assertions verifying `train_hives ∩ val_hives = ∅` and `train_hives ∩ test_hives = ∅`.
4. **Statistical Reporting Standard:** Every model promotion report must include:
   - Stratified / group-disjoint 5-fold CV `mean ± std` for Weighted F1, Macro F1, Precision, Recall
   - 1,000-resample bootstrap 95% confidence intervals and McNemar's / DeLong's paired significance tests against the incumbent production model
   - Pre- vs. post-Temperature Scaling $\mathrm{ECE}_{10}$ and Brier Score
   - Absolute-count confusion matrices (essential for rare classes such as *missing queen*)
   - Synthetic IoT domain-shift stress test (Gaussian blur + sensor noise + JPEG Q40–65 + lighting shift)

---

## 5. Measured Production Benchmarks (Current Deployed Weights)

| Model | Dataset & Validation Protocol | Headline Metrics | Edge Footprint & Latency |
| :--- | :--- | :--- | :--- |
| **BeeVision Stage 1 (`bee_varroa_yolo.pt`)** | `thohintrnhngc/bee-varroa-dataset` (13,507 images; 4,626 mite boxes) | **mAP@50 = 83.81%**, Precision 83.59%, Recall 79.85% | 6.48 MB (YOLOv8n) |
| **BeeVision Stage 2 (`bee_health_classifier.int8.onnx`)** | `jenny18/honey-bee-annotated-images` (5-fold CV + 15% held-out + IoT shift) | **5-Fold wF1 = 0.9736 ± 0.0053**, Test $\mathrm{ECE}_{10}$ = **0.0167**, Brier = 0.0538, **IoT Domain-Shift wF1 = 0.9665 (0.0% drop)** | 21.0 MB INT8 (192 ms CPU) / 80.6 MB FP32 (83.5 ms CPU) |
| **BeeSound v4.1 (`beesound_v3_ensemble.json`)** | `annajyang/beehive-sounds` + `augustin23/beetogether` (22,917 windows, **12-hive strict LOHO**) | **LOHO Macro-F1 = 0.3798** (+30% vs v3.2), BalAcc = 0.4023, Stressed F1 = 0.5310, TBON Bee Gate PR-AUC = 0.7837 | 219.7 KB folded 2D-CNN JSON (~3 ms browser JS) |

---

## 6. Implemented Codebase Map

- **Cross-Modal Bayesian Fusion Engine (PRD-05 v3.1):** `ml/fusion/multimodal_fusion.py` & `src/lib/multimodal-colony-fusion.ts` & `services/ml-api/app/multimodal_fusion.py`
- **Hive-Air Chalkbrood & Nosemosis Engine (*Sensors* 2026):** `src/lib/hive-air-disease-model.ts`
- **Optical Gate, SAHI 640×640, Queen Spotter, Liebefeld Census & Thermal Guardrails:** `ml/beehealth_ai/beehealth/optical_gate.py`, `ml/beehealth_ai/beehealth/iot_edge_runner.py`, `ml/beehealth_ai/beehealth/framesense.py`
- **Edge Sound v5.0 (PCEN, Dual-STFT, HNR/Flatness/Cicada Gate, Circadian EWMA):** `ml/beesound_ai/beesound/pipeline_v5.py`
- **UbiLab Field Validation Schema & Sanitizer:** `supabase/migrations/20261209180000_field_validation_ubilab_pipeline.sql`, `services/ml-api/training/sanitize_and_split.py`
- **Standalone Pi / Jetson ONNX Edge Inference:** `services/ml-api/edge/iot_infer.py`, `services/ml-api/training/iot_config.yaml`
- **Automated Regression & Gate Test Suites:** `ml/tests/test_multimodal_edge_gates.py`, `services/ml-api/tests/test_multimodal_and_sanitizer.py`

---

## 7. Scientific References

1. Stasiowska, D., et al. (2026). *Detecting chalkbrood and Nosema in honey bees from hive air using in-hive temperature, humidity, and gas-resistance telemetry.* **Sensors**, 26(22), 7162. DOI: `10.3390/s26227162`.
2. Dietemann, V., Nazzi, F., Martin, S. J., Anderson, D. L., Locke, B., Delaplane, K. S., et al. (2013). *Standard methods for Varroa research.* **Journal of Apicultural Research (COLOSS BEEBOOK)**, 52(1), 1–54.
3. Meikle, W. G., Rector, B. G., Mercadier, G., & Holst, N. (2008, 2018). *Within-day variation in continuous hive weight data as a measure of honey bee colony activity.* **Apidologie**, 39(6), 694–707.
4. Guo, C., Pleiss, G., Sun, Y., & Weinberger, K. Q. (2017). *On calibration of modern neural networks (Temperature Scaling).* **ICML 2017**.
5. Wang, Y., Getreuer, P., Hughes, T., Lyon, R. F., & Saurous, R. A. (2017). *Trainable frontend for robust and far-field keyword spotting (PCEN).* **IEEE ICASSP 2017**.
6. Lin, T.-Y., Goyal, P., Girshick, R., He, K., & Dollár, P. (2017). *Focal loss for dense object detection.* **IEEE ICCV 2017**.
