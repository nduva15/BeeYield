# PRD-05: Multimodal Bayesian Fusion & Telemetry Phenology Engine (`BF-FUSION-v3.0`)

**Status:** Active Engineering Specification  
**Scope:** Continuous hive weight and brood temperature phenology decomposition (PLIP Scale + ApiSense) fused via calibrated Bayesian log-odds with BeeVision v3.0 and Edge Sound v5.0.

---

## 1. Problem & Scientific Rationale

Why raw temperature and raw weight thresholds fail in tropical/East African apiculture:
- External tropical temperature swings (`18°C` night to `38°C` afternoon) bleed into hive enclosures, and raw hive weight shifts from rain absorption, hive inspections, and daily forager departure.
- **Weight Decomposition (Meikle et al., 2008, 2016, 2018):** Splitting continuous hive weight into a **25-hour centered running average** (computing Weekly Change in Running Average Weight, **WCRAW**, in `g/day` for true nectar flow vs. dearth) and **hourly detrended weight amplitude ($W_a$)** via 3-day sine-curve fitting linearly tracks adult foraging workforce mass during nectar flows.
- **Brood Thermoregulation Amplitude ($T_a$):** Honeybees tightly regulate capped brood at `34.0–36.0°C`. Detrended daily internal temperature amplitude ($T_a$) is inversely correlated with sealed brood mass ($R^2 = 0.952$):
  $$\log(\text{brood mass}) = 4.122 - 0.0134 \cdot T_a$$
  Rising $T_a$ (falling Thermoregulation Index $TI = 1 - T_a / T_{\text{ext}}$) detects brood break or queen failure days before raw mean temperature drops.
- **Swarming Thermo-Acoustic Coupling (Ferrari et al., 2008):** Immediately prior to prime-swarm lift-off, hive brood temperature rises (`33°C → 35°C`) for flight-muscle warming, then drops sharply (`>= 1.5°C` from `>= 35°C` peak) via intense wing ventilation concurrently with the `500–600 Hz` acoustic surge.
- **Dual-Pathway *Apis mellifera scutellata* Absconding (McNally & Schneider, 1992):**
  - **Pathway A (Seasonal Dearth / Resource Migration):** Sustained negative WCRAW (`>= 14 days`) + falling `TI` + declining forager flux + `48h` sound restlessness.
  - **Pathway B (Disturbance-Induced Absconding):** Rapid nest abandonment triggered by ant/SHB/predator intrusion, or severe interior overheating (`>= 37.5°C` + `600–2,000 Hz` agitation bursts). Unnecessary hive openings triggered by false alarms directly provoke Pathway B.

---

## 2. Core Scientifically Proven Modules

### 2.1 PLIP Scale Continuous Weight Phenology (`ml/fusion/weight_phenology.py`)
- **`compute_25h_running_average`:** Centered 25-hour running average removing diurnal foraging oscillation.
- **`compute_wcraw_g_per_day`:** Weekly Change in Running Average Weight (`g/day` net nectar accumulation vs. dearth consumption) + `sustained_dearth_14d` detection (`>= 14 days` of negative WCRAW).
- **`compute_detrended_weight_amplitude`:** Hourly detrended weight amplitude ($W_a$) via 3-day (72-hour) 24h-period sine-curve harmonic least-squares fitting to track foraging workforce mass.
- **`detect_sudden_biomass_loss`:** Separates sudden swarm/absconding departure (`-0.8 kg` to `-2.5 kg` within `60 min`) from normal midday forager egress (`-0.15 kg` to `-0.4 kg` returning by dusk).

### 2.2 ApiSense Brood Thermoregulation Engine (`ml/fusion/thermal_phenology.py`)
- Tracks mean brood core temperature (`34.0–36.0°C` optimal) and 24-hour detrended internal temperature amplitude ($T_a$) relative to external ambient amplitude ($T_{\text{ext}}$).
- **Thermoregulation Index (`TI = 1 - T_a / T_ext`):**
  - `TI >= 0.85`: Confirms active capped brood rearing.
  - `TI < 0.65` sustained over `48 hours`: Indicates brood break, queenlessness, or colony collapse.
- **Sealed Brood Mass Proxy:** `estimate_log_brood_mass(T_a) = 4.122 - 0.0134 * T_a`.
- **Swarm Thermal Coupling:** Detects pre-swarm rise (`>= 35.0°C`) followed by sharp ventilation drop (`>= 1.5°C`).
- **Heat-Stress Ceiling:** Interior brood core `>= 37.5°C` flags lethal brood overheating / absconding trigger.

### 2.3 Calibrated Bayesian Log-Odds Fusion (`ml/fusion/multimodal_fusion.py`)
- Combines calibrated probabilities across available modalities (Vision, Sound, Thermal, Weight) weighted by each modality's real-time quality gate score (`0.0–1.0`):
  $$\text{logit}(P_{\text{fused}}) = \text{logit}(P_{\text{prior}}) + \sum_{m \in \text{active}} w_m \cdot \bigl(\text{logit}(P_m) - \text{logit}(P_{\text{prior}})\bigr)$$
- Gracefully degrades when any sensor is offline or night-sleeping; uncorroborated single-sensor anomalies route silently to `watch_list` instead of SMS.

### 2.4 Corroboration & Persistence Policy Matrix

| Event Class | Required Multi-Sensor Corroboration Logic | Field Action (`status`) |
|---|---|---|
| **Prime Swarm Imminent** | Sound `500–600 Hz` surge (`prob >= 0.85`) AND (Temp drop `>= 1.5°C` from `>= 35°C` peak OR Entrance bearding/turbulence) | `swarm_urgent` (if weight drops `>= 0.8 kg` in 1h → `swarm_departed`) |
| **Cast Swarm (Afterswarm)** | Sound Queen Tooting (`350–500 Hz`) + Quacking (`200–350 Hz`) across `>= 2` windows | `cast_swarm_alert` — Inspect/cull surplus queen cells within 24–48h |
| **Queenless / Brood Break** | Sound roaring `250–450 Hz` (`>= 24h`) AND (`TI < 0.65` rising $T_a$ OR Vision pollen return `< 10%` baseline / spotty brood) | `queenless_alert` — Single-sensor signal stays silent on `watch_list` |
| **Absconding — Pathway A (Dearth)** | Sustained negative WCRAW (`>= 14 days`) + falling `TI` + declining forager flux + `48h` sound restlessness | `dearth_absconding_risk` — Emergency water + supplemental feeding/shade |
| **Absconding — Pathway B (Disturbance)** | Vision ant/SHB/predator (`>= 0.80`) OR (Interior Temp `>= 37.5°C` + `600–2,000 Hz` agitation bursts) | `disturbance_urgent` — Immediate SMS: grease ant guards, add shade, reduce entrance |
| **Robbing / Predator Attack** | Daytime `600–2,000 Hz` bursts (`z >= 3.0σ`) AND (Vision entrance fighting `>= 0.80` OR negative weight spike `< -150 g/hr`) | `robbing_critical` — Immediate SMS: narrow entrance + inspect ant/badger barriers |
| **Critical Varroa / DWV** | Vision `varroa`/`dwv >= 0.85` + ILE confirms `>= 2` mites per 100 tracked bees across `>= 3/5` bursts | `varroa_action` — Push visual crop evidence; schedule 300-bee alcohol wash |

---

## 3. Acceptance Criteria
- **End-to-End Field False Alarm Rate:** `<= 0.5` false SMS alerts per hive per month across a 30-day continuous field deployment.
- **Graceful Degradation:** Loss of any single sensor (e.g., nighttime camera off or scale disconnected) never crashes fusion; decision engine dynamically adjusts confidence ceilings and routes uncorroborated single-sensor anomalies to `watch_list` instead of SMS.
