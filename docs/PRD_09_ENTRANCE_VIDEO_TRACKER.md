# PRD-09: Scientific Hive-Entrance Video Multi-Object Tracker & Traffic Biometrics (BeeTrack v2.0)

**Document ID:** `PRD-09`  
**Version:** `2.0-scientific`  
**Status:** Engineering & ML Specification (Ready for Implementation)  
**Owner:** BeeYield AI / BeeVision & Edge Telemetry Team  
**Target Subspecies & Hives:** East African *Apis mellifera scutellata* (Kenya Top-Bar Hives [KTBH], Langstroth, and Log Hives)  
**Upstream / Downstream Links:** [PRD-01 Optical/OOD](PRD_01_BEEVISION_OPTICAL_OOD.md) · [PRD-05 Multimodal Bayesian Fusion](PRD_05_MULTIMODAL_BAYESIAN_FUSION.md) · [BeeVision Scientific PRD](BEEVISION_SCIENTIFIC_PRD.md) · [PRD-08 Active Learning Loop](PRD_08_ACTIVE_LEARNING_DISTILLATION_LOOP.md)

---

## 1. Executive Summary & Root-Cause Audit of Current Failures

The current Entrance Video Tracker (`BeeVisionCVLab.tsx` Tab 3 → `POST /api/v1/image/track-sequence` → `services/ml-api/app/tracker.py`) is **non-functional in production and scientifically invalid** due to six concrete engineering and ML gaps:

| # | Current Code Location | Observed Defect | Scientific / Operational Consequence |
|---|---|---|---|
| **1** | [BeeVisionCVLab.tsx](../src/components/beeyield/BeeVisionCVLab.tsx#L320-L346) | `sampleFramesFromVideoFile()` uniformly samples $N$ frames across the full video duration (e.g., 15 frames over 15 s = **1.0 FPS**). | At 1 FPS, a walking bee (50 mm/s) moves ~4.3 body lengths and a flying bee (1–5 m/s) exits the entire frame. Inter-frame IoU drops to **0.00**, breaking every track and inflating `unique_tracks` by 5–15×. |
| **2** | [tracker.py](../services/ml-api/app/tracker.py#L68-L158) | Greedy IoU-only matching (`iou_threshold=0.25`) with scalar exponential velocity smoothing, no Hungarian assignment, no ByteTrack 2-stage low-conf recovery, and **no virtual entrance tripwire line**. | Cannot distinguish **entering (`IN`)** vs. **exiting (`OUT`)** vs. **fanning/guarding** bees; cannot compute net foraging flux, pollen return ratio, or orientation-flight vs. robbing signatures. |
| **3** | [tracker.py](../services/ml-api/app/tracker.py#L138-L149) | Single-frame substring tag matching (`if "varroa" in tags: varroa_alerts += 1`). | One noisy frame out of 30 triggers a Varroa, DWV, or wasp alert — violating PRD-05 false-alarm safety (`Precision ≥ 0.92`). |
| **4** | [services/ml-api/weights/](../services/ml-api/weights/) | Only comb/individual-bee weights (`bee_varroa_yolo.pt`, `bee_health_classifier.onnx`) exist; **zero entrance-domain training data or weights** have been trained. | Severe domain shift on oblique/top-down entrance boards, partial bees emerging from KTBH holes, midday shadow stripes, pollen pellets, and hornet/wasp predators. |
| **5** | [api/](../api/) & [main.py](../services/ml-api/app/main.py#L250-L310) | `/api/v1/image/track-sequence` only exists in the self-hosted `services/ml-api` FastAPI container (not Vercel edge), runs full TTA per frame synchronously, and caps at 60 uploaded frames. | Fails on Vercel deployments without `ML_API_URL`; synchronous per-frame inference times out on 15–30 FPS clips. |
| **6** | [tracker.py](../services/ml-api/app/tracker.py#L151-L158) | Outputs raw unnormalized counts (`unique_tracks`, `pollen_carriers`) with no physical scale (`px/mm`), no FPS/duration normalization, and no circadian/weather baseline. | Counts are not comparable across cameras, clip lengths, times of day, or ambient temperatures, and cannot feed PRD-05 Bayesian Fusion. |

**Objective of PRD-09:** Replace the prototype with **BeeTrack v2.0** — a scientifically calibrated, entrance-trained multi-object detection, tracking, directional flux, and behavioral-biometrics system that runs both in the web/mobile client (burst video or live camera) and on solar IoT edge cameras (Raspberry Pi 4/5, Jetson Orin Nano, Coral TPU), feeding calibrated likelihood ratios directly into **PRD-05 Multimodal Bayesian Fusion**.

---

## 2. Apicultural Physics & Optical Engineering Requirements

### 2.1 *Apis mellifera scutellata* Entrance Kinematics & Nyquist Sampling
To maintain unbroken multi-object trajectories (`IoU > 0.25` or centroid displacement $< 0.8 \times \text{body length}$ between consecutive frames), sampling must satisfy the kinematic Nyquist bound:

$$
f_{\text{fps}} \ge \frac{v_{\max}}{\alpha \cdot L_{\text{bee}}}
$$

where for East African *A. m. scutellata*:
- Mean worker body length $L_{\text{bee}} = 11.5\text{ mm}$ (range $10.8\text{–}12.4\text{ mm}$).
- Maximum allowable inter-frame displacement factor $\alpha = 0.6$ body lengths ($\approx 6.9\text{ mm/frame}$).
- **Landing-board walking speed** $v_{\text{walk}} \approx 30\text{–}90\text{ mm/s}$ → requires **$f_{\text{fps}} \ge 15\text{ FPS}$** (optimal: **20–30 FPS**).
- **Take-off / landing approach speed** $v_{\text{flight}} \approx 250\text{–}800\text{ mm/s}$ → requires **$f_{\text{fps}} = 30\text{ FPS}$** (or **60 FPS** for free-flight vector estimation) and **motion-blur shutter speed** $t_{\text{shutter}} \le \frac{1}{500}\text{ s}$ (so blur streak $\Delta x = v \cdot t_{\text{shutter}} \le 1.6\text{ mm} < 0.15\,L_{\text{bee}}$).

### 2.2 Spatial Resolution (`px/mm`) & Optical Gate
Mirroring [framesense_dots.py](../ml/beehealth_ai/beehealth/framesense_dots.py), physical scale is auto-calibrated from median detected worker bee length ($11.5\text{ mm}$) or known entrance slit width ($W_{\text{slit}}$):

| Target Biometric | Min Resolution ($\text{px/mm}$) | Min Pixels on Target | Min FPS | Gating Policy When Unmet |
|---|---:|---:|---:|---|
| **Traffic Count (`IN` / `OUT` Flux)** | `1.5 px/mm` | $\ge 17\text{ px}$ / bee | `12 FPS` | Block flux count; prompt user to move camera to 25–45 cm or record ≥ 15 FPS |
| **Pollen Corbiculae (Pollen Loads)** | `3.0 px/mm` | $\ge 6\text{ px}$ / pellet | `15 FPS` | Suppress `pollen_foraging_ratio`; report `"macro_or_closer_required"` |
| **Wasp / Hornet / Robbing Aggression** | `2.0 px/mm` | $\ge 30\text{ px}$ / wasp | `15 FPS` | Suppress predator alert if optical gate fails |
| **Phoretic Varroa / DWV at Entrance** | `5.0 px/mm` | $\ge 7.5\text{ px}$ / mite | `20 FPS` + sharp (`Tenengrad ≥ 60`) | **Strictly disabled** on standard wide entrance cameras; enabled ONLY on macro entrance tunnel cams (8–15 cm, diffused LED) |

### 2.3 Hive Entrance Geometry (East African Context)
The tracker must support **both** major Kenyan hive entrance geometries via a configurable **Entrance Virtual Gate (EVG)**:
1. **Langstroth Slit Entrance:** Linear horizontal strip ($100\text{–}380\text{ mm} \times 8\text{–}12\text{ mm}$) with a flat landing board. Represented by a directed line segment $P_1 \to P_2$ with unit normal $\hat{\mathbf{n}}_{\text{in}}$ pointing **into** the hive.
2. **Kenya Top-Bar Hive (KTBH) Multi-Hole Entrance:** 3–8 circular/slotted holes ($\varnothing\,12\text{–}20\text{ mm}$) along the front bevel. Represented by a polyline or multi-zone polygon mask where crossing from exterior region $\Omega_{\text{ext}}$ to interior entrance zone $\Omega_{\text{in}}$ registers `IN` (and vice versa for `OUT`).

---

## 3. Dataset Engineering, Class Taxonomy & Anti-Leakage Protocol

### 3.1 8-Class Entrance Detection Taxonomy (`entrance_v2.yaml`)
Unlike comb photos (dense cells), entrance video requires a specialized low-latency detector taxonomy:

| Class ID | Class Name | Biological Definition & Visual Cues | Tracking Role |
|---:|---|---|---|
| `0` | `bee_unloaded` | Worker bee without visible corbicular pollen loads | Primary traffic & flux counter |
| `1` | `bee_pollen` | Returning forager with visible yellow/orange/cream/purple pollen pellets on hind-leg corbiculae | Pollen Foraging Ratio (PFR) & floral intake |
| `2` | `drone_bee` | Larger, blunt-abdomen male bee | Reproductive / mating-flight phenology |
| `3` | `bee_fanning` | Stationary bee at entrance with raised abdomen, exposed Nasonov gland, or high-frequency wing blur | Thermoregulation / honey-ripening / orientation cue |
| `4` | `wasp_hornet` | *Philanthus* (beewolf), *Vespa*, *Polistes*, or *Palarus* hovering/hawking at entrance | Urgent predator defense alert |
| `5` | `ant_or_shb` | Safari ants (*Dorylus*), sugar ants, or Small Hive Beetle (*Aethina tumida*) on landing board | Pest invasion alert |
| `6` | `dead_or_ejected_bee` | Larva/pupa/adult bee dragged out by undertaker bees (hygienic/chalkbrood/poisoning signal) | Acute pesticide / disease / starvation indicator |
| `7` | `varroa_or_dwv_suspect` | Visible phoretic mite or shriveled wings (evaluated ONLY when $\text{px/mm} \ge 5.0$) | Routed to Stage-2 `128×128` micro-verifier |

### 3.2 Multi-Source Training Corpus & Field Collection Plan

| Dataset Source | Approximate Scale | Domain Contribution | Role in Training |
|---|---:|---|---|
| **Kulyukin BeePi / Omnidirectional Entrance Videos** | ~15k labeled frames | Continuous entrance traffic, varying lighting | Stage-1 pretraining (traffic & motion) |
| **Bjerge et al. (2023) Pollen-Bearing Bee Dataset** | ~7,500+ annotated bees | High-precision pollen corbiculae vs. unloaded workers | Pollen head & `bee_pollen` recall |
| **BeeAlarmed / Roboflow Hive Entrance & Wasp Sets** | ~12k images | Predators (wasps/hornets), entrance crowds | Hard predators & crowding |
| **Kenyan *A. m. scutellata* Field Corpus (Kibwezi / Makueni / Rift Valley)** | Target: **≥ 60 video clips** (20+ distinct hives, KTBH + Langstroth, 30 s @ 30 FPS) | Local dark-striped *scutellata* morphology, red-soil dust, Acacia/sunflower pollen colors, harsh equatorial sun/shadow stripes | Mandatory fine-tuning & held-out **External Field Benchmark** |

### 3.3 Strict Leakage-Free Splitting (Zero Temporal Leakage)
- **Unit of split = Hive ID + Recording Date (`hive_id × date`)**: Frames from the same video clip or same hive on the same day **never** appear in both train and validation/test sets.
- **Stratification:** Balanced across hive type (`ktbh`, `langstroth`), lighting bucket (`harsh_sun`, `partial_shade`, `overcast`, `dusk`), traffic density (`low <20/min`, `medium 20–100/min`, `high >100/min`), and pollen prevalence.
- **Hard-Negative Mining:** Explicitly include empty entrance boards with moving shadows, wind-blown leaves, raindrops, and propolis reflections to drive background false-positive rate $< 0.01\text{ FP/frame}$.

---

## 4. Model & Tracking Architecture (`BeeTrack v2.0`)

```mermaid
flowchart LR
    V["Input: Contiguous Burst Video\n(>=15-30 FPS, 5-15 s) or Live Stream"] --> OG["Stage 0: Optical & FPS Gate\n(FPS>=12, Tenengrad, Glare, px/mm)"]
    OG -->|Rejected| CO["Bilingual EN/SW\nCamera Coaching"]
    OG -->|Pass| D["Stage 1: YOLO11n-P2 Entrance Detector\n(640x640, INT8 QDQ ONNX / WebGPU)"]
    D --> BT["Stage 2: ByteTrack + Kalman + Hungarian\n(2-Stage High/Low Conf Association)"]
    BT --> EVG["Stage 3: Virtual Entrance Gate (EVG)\nHysteresis Band Crossing (IN / OUT / Guard)"]
    BT --> KOFN["Stage 4: Temporal k-of-n Track Verifier\n(Pollen, Fanning, Predator, Macro Mite)"]
    EVG --> BIO["Stage 5: Scientific Biometrics\n(Flux, PFR, FAI, Robbing/Orientation Score)"]
    KOFN --> BIO
    BIO --> FUS["PRD-05 Bayesian Multimodal Fusion\n+ Khoury ODE Colony Dynamics"]
```

### 4.1 Stage 1: Entrance-Trained Detector (`YOLO11n-P2-Entrance`)
- **Backbone/Head:** `YOLO11n` (with optional `P2` stride-4 head for small pollen pellets & ants) at `640×640` input resolution.
- **Entrance-Specific Augmentations:**
  - Directional linear **motion blur** (kernel 3–9 px along random flight vectors).
  - Synthetic **slatted shadow stripes** (mimicking hive roof overhang in equatorial midday sun).
  - HSV jitter calibrated for Kenyan yellow/orange/white/dark-purple pollen loads.
  - Copy-paste crowding augmentation (simulating peak midday foraging & orientation flights).
- **Edge Targets:**
  - FP32 ONNX (`~10 MB`) & Static INT8 QDQ ONNX (`~3.2 MB`, calibrated on 300 Kenyan entrance frames).
  - Latency: **≤ 35 ms/frame** on Raspberry Pi 5 / Jetson Orin Nano (**~28 FPS**), **≤ 25 ms/frame** on modern mobile WebGPU/WASM.

### 4.2 Stage 2: ByteTrack + 8-State Constant-Velocity Kalman Filter
Replace greedy IoU in `services/ml-api/app/tracker.py` with a deterministic **ByteTrack** implementation:
- **State vector:** $\mathbf{x} = [u, v, s, r, \dot{u}, \dot{v}, \dot{s}, \dot{r}]^\top$ (centroid, area, aspect ratio, and velocities) updated by a full Kalman filter with adaptive measurement noise scaled by detection confidence.
- **Two-Stage Optimal Association (`scipy.optimize.linear_sum_assignment`):**
  1. **Stage A (High-confidence detections, $c \ge \tau_{\text{high}} = 0.45$):** Match against active tracks using combined cost $C_{ij} = (1 - \text{IoU}_{ij}) + \lambda_d \cdot \frac{\|\mathbf{p}_i - \mathbf{p}_j\|_2}{L_{\text{bee,px}}}$.
  2. **Stage B (Low-confidence detections, $0.15 \le c < 0.45$):** Match remaining unmatched tracks to recover **motion-blurred** or **partially occluded** bees without spawning ghost tracks.
- **Track Lifecycle:**
  - Tentative tracks require `min_hits = 3` consecutive (or 3 of 4) frames before being confirmed for counting/alerts (eliminates 1-frame shadow/dust glitches).
  - `max_age = round(0.4 * fps)` frames (e.g., 12 frames at 30 FPS) to bridge brief bee-over-bee occlusion on the landing board.

### 4.3 Stage 3: Virtual Entrance Gate (EVG) with Hysteresis Band
To prevent double-counting bees oscillating on the landing board threshold:
- Define the entrance line $L_{\text{gate}}$ with unit inward normal $\hat{\mathbf{n}}_{\text{in}}$ and a **hysteresis deadband** of width $\pm \delta$ ($\delta = 0.35\,L_{\text{bee,px}}$).
- Signed distance of track centroid $\mathbf{p}_t$ from the gate: $d_t = (\mathbf{p}_t - \mathbf{p}_0) \cdot \hat{\mathbf{n}}_{\text{in}}$.
- A confirmed track registers:
  - **`IN` crossing:** Last confirmed state was $d < -\delta$ (exterior) and current state reaches $d > +\delta$ (interior), with net displacement $\Delta d > 2\delta$.
  - **`OUT` crossing:** Last confirmed state was $d > +\delta$ (interior) and current state reaches $d < -\delta$ (exterior).
  - **`GUARD / FANNING`:** Track dwell time $> 3.0\text{ s}$ with net displacement $< 1.5\,L_{\text{bee}}$ inside the landing-board zone.
- Each track ID is allowed at most **1 `IN` and 1 `OUT` event** per continuous track unless it exits the hysteresis zone for $\ge 1.0\text{ s}$.

### 4.4 Stage 4: Temporal `k-of-n` Track-Level Attribute Voting
Eliminate single-frame false positives by aggregating calibrated probabilities across the track's lifetime:
- **Pollen Forager (`is_pollen_carrier`):** Track crosses `IN` **and** $\ge 3$ frames (or $\ge 40\%$ of visible track frames with $\text{px/mm} \ge 3.0$) have $P(\text{bee\_pollen}) \ge 0.60$.
- **Predator Alert (`wasp_hornet`):** Confirmed track (`hits ≥ 4`) with mean calibrated $P(\text{wasp\_hornet}) \ge 0.80$ over $\ge 3$ frames.
- **Macro Varroa / DWV Alert:** Strictly gated by $\text{px/mm} \ge 5.0$ + `Tenengrad ≥ 60` + Stage-2 `128×128` crop verifier agreeing on **$\ge 2$ distinct frames** of the same track ($P_{\text{cal}} \ge 0.85$).

---

## 5. Scientific Entrance Biometrics & PRD-05 Fusion Coupling

### 5.1 Core Quantitative Biometrics (Per Sampling Window $T$ seconds)

| Metric | Formula | Biological Interpretation |
|---|---|---|
| **Inward Foraging Rate** | $R_{\text{in}} = \frac{60}{T} N_{\text{in}}\;(\text{bees/min})$ | Returning forager arrival rate |
| **Outward Flight Rate** | $R_{\text{out}} = \frac{60}{T} N_{\text{out}}\;(\text{bees/min})$ | Outgoing forager departure rate |
| **Net Traffic Flux** | $\Delta R = R_{\text{in}} - R_{\text{out}}\;(\text{bees/min})$ | Balanced ($\approx 0$) during steady foraging; sharply negative during **swarm departure** or **absconding**; sharply positive before rainstorms |
| **Pollen Foraging Ratio (PFR)** | $\text{PFR} = \frac{N_{\text{pollen,in}}}{\max(N_{\text{in}}, 1)} \in [0, 1]$ | Direct proxy for **open-brood demand** & queen-laying vigor (drops sharply 3–5 days after queen loss or brood break) |
| **Circadian Foraging Activity Index (FAI)** | $\text{FAI}_t = \frac{R_{\text{in},t} + R_{\text{out},t}}{\mu_{\text{hive}}(h_t, T_{\text{amb}}) + \epsilon}$ | Weather- and hour-of-day-normalized activity ratio against the hive's 14-day rolling baseline at hour $h_t$ and ambient temp $T_{\text{amb}}$ |
| **Undertaker / Mortality Index** | $U = \frac{60}{T} N_{\text{dead\_ejected}}\;(\text{bees/min})$ | Early warning for **acute pesticide exposure**, starvation, or chalkbrood/viral die-off |

### 5.2 Behavioral Event Discriminators (Kinematic Signatures)
1. **Orientation Flights (Benign — Do NOT Alert Swarm):**
   - Occurs between 11:00–16:00 local time, lasts 15–30 min, high track count near entrance with **oscillatory hovering velocity vectors** ($\text{tortuosity} = \frac{\text{path length}}{\text{net displacement}} > 2.8$) and **near-zero net outflow** ($|\Delta R| / (R_{\text{in}} + R_{\text{out}}) < 0.15$).
2. **Prime Swarm / *A. m. scutellata* Absconding Departure (Urgent):**
   - Sustained unidirectional mass outflow: $R_{\text{out}} > 3 \times \mu_{\text{hive}}$, $\frac{R_{\text{out}}}{R_{\text{in}} + R_{\text{out}}} > 0.85$ for $\ge 3\text{ min}$, low tortuosity ($< 1.4$). Feeds directly into **PRD-05** to corroborate acoustic 500–600 Hz surge and scale weight drop ($\Delta W \ge 1.2\text{ kg}$).
3. **Robbing Attack (Urgent):**
   - High erratic lateral motion along entrance cracks (high angular velocity variance), fighting pairs (overlapping stationary clusters with erratic jitter), elevated `dead_or_ejected_bee`, and persistent late-dusk activity when neighboring hives are quiet.
4. **Khoury ODE Forager-Mortality Coupling:**
   - Daily integrated deficit $\sum (N_{\text{out}} - N_{\text{in}})$ over dawn-to-dusk windows provides an empirical estimate of **forager death rate $m$** for `ml/fusion/apiculture_science.py` (`khoury_colony_dynamics_ode`), flagging when $m$ approaches the critical collapse threshold ($m > 0.35\text{ d}^{-1}$).

---

## 6. End-to-End System Architecture (Fixing Web, Vercel & Edge)

### 6.1 Client-Side Video Burst Extraction ([BeeVisionCVLab.tsx](../src/components/beeyield/BeeVisionCVLab.tsx))
- **Fix Frame Sampling:** Never uniformly sample across the whole video. Instead:
  - Extract a **contiguous 5–10 second burst at 15 FPS** (75–150 consecutive frames, $\Delta t = 66.7\text{ ms}$) starting from a user-selectable scrubber timestamp (default: peak-motion 5 s window).
  - Preserve frame width $\ge 960\text{ px}$ (or `1280×720` when pollen mode is active).
  - Record exact `fps`, `duration_s`, and per-frame `timestamp_ms` and send them in the API payload.
- **Interactive Virtual Entrance Gate UI:** Allow the user to drag a 2-point entrance line (with an `IN →` arrow toggle) directly over the first video frame, persisted per `hive_id`.
- **Optical & FPS Pre-Flight Gate:** Reject clips with `fps < 10`, severe blur, or clip duration `< 2 s` with bilingual EN/SW guidance before uploading.

### 6.2 Inference Execution Tiers
1. **Primary (Edge / Self-Hosted ML API):** `POST /api/v1/image/track-sequence` in `services/ml-api` upgraded to accept:
   - Either raw video (`multipart/form-data` `.mp4`/`.webm`, decoded server-side with `cv2.VideoCapture` / `av` at 15–30 FPS — eliminating 100-file multipart overhead!), **or** ordered burst frames + `fps` + `gate_line`.
   - Runs batched `YOLO11n-P2-Entrance` ONNX inference (batch size 8–16) + `ByteTrackEntranceTracker` + `k-of-n` voting.
2. **Browser-Native Fallback (Vercel Deployments without `ML_API_URL`):**
   - Run quantized `yolo11n_entrance_int8.onnx` directly in the browser via **`onnxruntime-web` (WebGPU / WASM)** + TypeScript port of `ByteTrackEntranceTracker` (`src/lib/entrance-bytetrack.ts`).
   - Zero server timeout, zero video upload bandwidth for rural Kenyan 3G/4G connections, and **100% functional on Vercel** even when `ML_API_URL` is unset.

---

## 7. Scientific Validation, Metrics & Release Promotion Gates

All models and tracker releases must pass **hive-disjoint** held-out field benchmarks (minimum 20 Kenyan hives, 60 clips) with **hive-clustered bootstrap 95% confidence intervals** (using `ml/beehealth_ai/beehealth/scientific_stats.py`):

| Evaluation Domain | Metric | Minimum Promotion Gate |
|---|---|---|
| **Detection (Stage 1)** | `mAP@50` (all classes) / `mAP@50` (`bee_pollen`, `wasp_hornet`) | `≥ 0.85` overall · `≥ 0.82` pollen · `≥ 0.88` wasp/hornet |
| **Multi-Object Tracking** | **HOTA** / **MOTA** / **IDF1** | `HOTA ≥ 0.68` · `MOTA ≥ 0.72` · `IDF1 ≥ 0.75` |
| **Directional Flux Counting** | `IN` / `OUT` Count **MAPE** & **Bland-Altman LoA** vs. human double-annotated ground truth | `MAPE ≤ 10%` (low/med traffic) · `≤ 15%` (high traffic) · bias within `±5%` |
| **Pollen Foraging Ratio (PFR)** | Mean Absolute Error vs. manual pollen count ($\ge 3.0\text{ px/mm}$) | `MAE ≤ 0.04` (4 percentage points) |
| **Calibration & Safety** | Expected Calibration Error (**ECE**) & Predator/Alert Precision | `ECE < 0.05` · Alert `Precision ≥ 0.92` |
| **Domain-Shift Robustness** | Drop under synthetic midday glare + motion blur + JPEG Q55 | `ΔHOTA ≤ 0.06` · `ΔMAPE ≤ 4%` |
| **Edge Latency** | End-to-end detect + track per frame | `≤ 40 ms` (Pi 5 / Jetson) · `≤ 35 ms` (WebGPU) |

---

## 8. Phased Implementation Roadmap (Mapped to BeeYield Repo)

- **Phase 1 — Scientific Tracker & Video API Upgrade (Immediate, 1–2 days):**
  - Replace greedy IoU in [services/ml-api/app/tracker.py](../services/ml-api/app/tracker.py) with **ByteTrack + Kalman + Hungarian (`linear_sum_assignment`) + Virtual Entrance Gate (hysteresis band) + `k-of-n` track attribute voting + orientation/robbing/flux biometrics**.
  - Upgrade `POST /api/v1/image/track-sequence` (and add `POST /api/v1/video/track-entrance` for direct `.mp4`/`.webm` decoding at 15–30 FPS).
  - Fix [BeeVisionCVLab.tsx](../src/components/beeyield/BeeVisionCVLab.tsx) to extract **contiguous 15 FPS bursts** (not 1 FPS uniform samples), add the interactive draggable entrance gate line, and display `IN/OUT` flux, `PFR`, and optical/FPS gating feedback.
  - Add pytest suite `services/ml-api/tests/test_entrance_bytetrack.py` validating crossing hysteresis, occlusion recovery, `k-of-n` false-positive rejection, and orientation vs. swarm discrimination.
- **Phase 2 — Entrance Dataset Curation & `YOLO11n-P2-Entrance` Training (1 week):**
  - Add `ml/beehealth_ai/configs/entrance_yolo11n_v2.yaml` and `ml/beehealth_ai/scripts/train_entrance_detector.py` (with motion-blur/shadow-stripe augmentations, hive-disjoint splits, temperature scaling, and Static INT8 QDQ ONNX export).
  - Train on combined public entrance + pollen datasets (`BeePi` + `Bjerge Pollen` + `BeeAlarmed/Wasp`), export `services/ml-api/weights/bee_entrance_yolo11n.onnx` & `public/models/bee_entrance_yolo11n.int8.onnx`.
- **Phase 3 — Browser-Native WebGPU/WASM Fallback & PRD-05 Fusion Wiring (3–5 days):**
  - Add `src/lib/entrance-bytetrack.ts` + `onnxruntime-web` inference so Vercel deployments run real-time entrance tracking locally with zero backend dependency.
  - Wire `EntranceBiometrics` (`fai`, `pfr`, `net_flux`, `swarm_outflow_prob`, `predator_prob`) into `ml/fusion/multimodal_fusion.py` and `ml/fusion/apiculture_science.py`.
- **Phase 4 — Kenyan Field Validation & Active Learning Loop (Ongoing):**
  - Collect 60+ KTBH & Langstroth entrance clips in Kibwezi/Makueni, run MOT/HOTA + Bland-Altman flux validation via `ml/beehealth_ai/scripts/field_validation_protocol.py`, and fine-tune via PRD-08 hard-negative active learning.
