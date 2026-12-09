# FrameSense Layer-2: Hexagonal Cell Detector & 7-Class Kenyan Comb Classifier Specification (`FS-CELL-v3.0`)

**Status:** Active ML & Field Annotation Specification

**Depends On:** PRD-01 (`optical_gate.py`), PRD-02 (`iot_edge_runner.py`), PRD-06 (Hive-Disjoint CV & Calibration), and `ml/beehealth_ai/beehealth/framesense_dots.py`

**Target Subspecies & Hive Hardware:** East African *Apis mellifera scutellata* across **Kenyan Top-Bar Hives (KTBH)**, **Log Hives**, and **Langstroth Frames** (Kibwezi / Makueni dryland apiaries).

---

## 1. Biological & Optical Constraints of Kenyan *A. m. scutellata* Comb

Public European comb-analysis pipelines (e.g., *DeepBee* trained on European *A. m. mellifera/ligustica* Langstroth wax foundation) fail in Kenyan field conditions for four physical reasons that dictate Layer-2 design:

1. **Smaller, Natural Cell Geometry:** Naturally drawn *A. m. scutellata* worker comb averages **`4.7–4.9 mm`** wall-to-wall pitch (vs. `5.2–5.4 mm` European foundation), with `~6.0–6.3 mm` drone cells and irregular pentagonal/heptagonal transition zones on frameless KTBH and log comb. Rigid global affine-grid templates misalign across curved natural comb; Stage 2A must use a **local keypoint/object cell-center detector** rather than a single global lattice fit.
2. **Dark Aged Dryland Beeswax:** High brood turnover and tropical propolis turn Kenyan comb near-black within 1–2 seasons. Color-thresholding heuristics confuse dark empty cells with *Varroa* mites, dry dark pollen, or sunken brood cappings.
3. **Hard Trigonometric Parallax Limit for Eggs:** A worker cell is roughly `4.9 mm` wide (`r = 2.45 mm`) and `10.5 mm` deep. To observe an egg (`1.5 × 0.4 mm`) resting on the cell floor without occlusion by the wax rim, the camera ray angle $\theta$ from normal must satisfy:

$$\tan(\theta) \le \frac{2.45\text{ mm}}{10.5\text{ mm}} \approx 0.233 \implies \theta \le 13.1^\circ$$

Standard smartphone lenses (`~64°` horizontal FOV) exceed `30°` toward frame edges, physically hiding cell floors outside the central viewing cone. This derives the mandatory **`egg_parallax_zone_radius_norm = 0.30`** (central 60% diameter) and **`≥ 8.0 px/mm`** macro resolution gate in `framesense_dots.py`.
4. **High *A. m. scutellata* Hygienic Uncapping & Specular Nectar Glare:** Fresh uncapped dryland nectar creates bright specular reflections that closely mimic pearly-white eggs (`1.5 mm`), while rapid hygienic uncapping leaves scattered open cells that must not be mislabeled as brood disease.

---

## 2. Two-Stage Layer-2 Architecture

Layer-2 runs only on frames that pass the PRD-01 Optical Gate (`tier != rejected`) and outputs `List[CellPrediction]` consumed directly by `build_framesense_dots()`.

### Stage 2A — Bee-Masked Local Hexagonal Cell Detector (`comb_cell_det_v3`)

* **Step 1 (Bee Occlusion Masking):** Import Stage-1 `bee_body`, `drone_bee`, `queen_bee`, and `queen_cell` boxes from `YOLO11n-P2`. Shrink each bee box inward by `10%` and mark it as an **occluded mask** so bees walking across comb are never cropped as comb cells.
* **Step 2 (Cell Center & Radius Detection):** Run a lightweight single-class anchor-free detector (`yolo11n-p2` single-class `comb_cell` or `CenterNet-MobileNetV3` keypoint heatmap) over SAHI `640×640` tiles (`20%` overlap, `max_det=2000` per tile).
* **Step 3 (Hexagonal Lattice Consistency & Scale Calibration):**
  * Merge tile detections with center-distance NMS (`min_dist = 0.55 × median_diameter_px`).
  * Filter isolated false detections on wooden top-bars, hive walls, or fingers by requiring each candidate cell to have at least `2` neighboring cells within `[0.75, 1.35] × median_pitch_px` (natural KTBH transition tolerance).
  * Compute exact **`px_per_mm = median_diameter_px / 4.9`** (`SCUTELLATA_CELL_PITCH_MM`), passing this auto-calibrated scale into `framesense_dots.py`.

### Stage 2B — Context-Padded 7-Class Cell Classifier (`comb_cell_cls_v3`)

* **Crop Geometry:** For each unoccluded cell center `(cx, cy, radius_px)`, extract a square native-resolution patch of side **`2.9 × radius_px`** (`1.45×` cell diameter) resized to **`64×64 px`**. Including the surrounding wax rim and edges of the 6 adjacent cells lets the model distinguish sunken/perforated cappings and specular rim reflections from true floor contents.
* **Backbone & Quantization:** `mobilenetv3_small_100` (width `0.75`, ~0.9M params) exported to **Static INT8 QDQ ONNX** via `quantize_static_int8.py` with per-class **Temperature Scaling (`T`)**.
* **Resolution-Aware Masking Head:** Before emitting `CellPrediction`, enforce `MIN_PX_PER_MM` from `framesense_dots.py`:
  * `px/mm` below `8.0` OR outside central `60%` cone → clamp `egg` output and redistribute to `empty` / `unverified_macro_required`.
  * `px/mm` below `5.5` → suppress `healthy_larva` dot emission.
  * `px/mm` below `4.5` → suppress `suspected_disease_cell` dot emission.
* **Batched Edge Execution Budget:** Process crops in fixed mini-batches of **`128 × [3, 64, 64]`** (`≤ 45 ms` per 1,000 cells on server CPU/Jetson Orin Nano; on Raspberry Pi 4, evaluate up to `512` centrally sampled cells in `≤ 180 ms`).

---

## 3. Seven-Class Taxonomy & Scientific Annotation Criteria

Every visible, unoccluded comb cell is assigned one mutually exclusive primary class (plus an optional `sub_label` for clinical traceability) OR discarded via two mandatory QC exclusion tags.

| Class ID | Label (`CellPrediction.label`) | Min `px/mm` | Visual Inclusion Criteria (Kenyan *A. m. scutellata*) | Hard Exclusion / Confuser Guardrails |
| --- | --- | --- | --- | --- |
| **0** | `egg` | `≥ 8.0` (+ central 60% cone) | Distinct pearly-white rice-grain cylinder (`~1.5 × 0.4 mm`), upright or slightly tilted on the cell floor with clear dark shadow contrast around its base. Optional `sub_label`: `single_centered_egg` vs. `multiple_or_wall_eggs` (laying-worker cue). | **Exclude** wet-nectar specular pinpoints (always sit on curved meniscus edges and lack cylindrical shadow), white wax flakes on rims, and cells outside the central viewing cone where the floor is partially hidden. |
| **1** | `healthy_larva` | `≥ 5.5` | Glistening pearly-white, plump, tightly curled C-shaped larva resting on a milky royal-jelly pool at the cell bottom (ages 4–8 days). | **Exclude** dull/yellowish/brownish, twisted, stretched, or melted larvae (route to `suspected_disease_cell`). |
| **2** | `healthy_capped_brood` | `≥ 2.5` | Intact, matte, fibrous, slightly convex wax capping (light tan on new wax to dark brown on aged dryland comb) with smooth unbroken dome. | **Exclude** shiny, flat, or translucent white/yellow wax cappings (route to `nectar_honey_cell`), and any capping with pinholes, chewed margins, or concave sunken center (`suspected_disease_cell`). |
| **3** | `pollen_cell` | `≥ 2.5` | Open cell packed `30%–90%` full with matte, granular, powdery bee bread (bright yellow, orange, ochre, dark red, or olive-brown in East African acacia/dryland flora). | **Exclude** smooth glossy liquid surfaces (`nectar_honey_cell`) and dry dusty chalkbrood mummies (hard, chalky white/gray/black hexagonal plugs → `suspected_disease_cell`). |
| **4** | `nectar_honey_cell` | `≥ 2.5` | Either (a) open cell containing glossy, reflective liquid nectar/unripe honey with a visible meniscus, OR (b) sealed honey cell with waxy, flat/slightly recessed, translucent/white-to-golden non-fibrous capping. | **Exclude** matte convex worker brood cappings (`healthy_capped_brood`). |
| **5** | `suspected_disease_cell` | `≥ 4.5` | Localized visible physical abnormality requiring field verification. Mandatory `sub_label` required: `perforated_or_sunken_capping`, `chalkbrood_mummy`, `discolored_or_melted_larva`, `sacbrood_pointed_head`, or `bald_brood_wax_moth_gallery`. | **Never** label as confirmed AFB or EFB from imagery alone. **Exclude** normal emerging adult bees chewing cleanly around the outer perimeter of a healthy cell with intact antennae/eyes visible. |
| **6** | `empty` | `≥ 2.5` | Clearly visible dry cell floor (empty dark or golden wax with no egg, larva, pollen, liquid meniscus, or mummy) within a well-lit perpendicular view. | **Exclude** cells whose bottom is hidden in deep black shadow (`luminance below 10`) or angled wall parallax — tag those `unreadable_parallax_or_shadow` instead of `empty` so the model does not learn false negatives for eggs! |

### Mandatory QC Discard Tags (Excluded from Training Loss)

* **`occluded_by_bee_or_frame`**: More than `30%` of the cell opening is covered by a bee leg/wing, hive tool, top-bar edge, or finger.
* **`unreadable_parallax_or_shadow`**: Cell wall obscures the bottom floor or internal shadow prevents seeing whether an egg/larva is present. *(Critical rule: never guess `empty` when the floor cannot be seen.)*

---

## 4. Field Capture & Ground-Truth Labeling Protocol (Kibwezi / Makueni Seed Set)

### 4.1 Dual-Distance Field Capture SOP (Low-Disturbance *A. m. scutellata* Handling)

Because *A. m. scutellata* defends aggressively and absconds under rough handling, capture must complete in **under 45 seconds per pulled frame/top-bar**:

1. **Gentle Bee Clearing:** Give one gentle vertical shake over the open hive (or lightly brush a `15 × 15 cm` brood patch) rather than scraping the entire frame bare.
2. **Shot A — Full-Frame Biometrics (`15–25 cm`, `2.5–5.5 px/mm`):**
   * Hold smartphone strictly perpendicular (`±5°`) in indirect shade (angle `30°` off midday sun; flash OFF).
   * Captures `healthy_capped_brood`, `pollen_cell`, `nectar_honey_cell`, `empty`, and Stage-1 bees/queen.
3. **Shot B — Macro Egg & Lesion Close-Up (`8–14 cm`, `≥ 8.0 px/mm`):**
   * Hold smartphone straight above an open brood patch containing uncapped cells; tap to focus on cell floors (not upper wax rims).
   * Required for all `egg`, `healthy_larva`, and `suspected_disease_cell` annotations.
4. **Mandatory Field Ground-Truth Metadata:** Automatically attach `apiary_id`, `hive_id`, `hive_type` (`langstroth` / `ktbh` / `log`), `lighting_bucket` (`dawn` / `noon_glare` / `shade` / `dusk`), `capture_mode` (`full_frame` / `macro`), and physical verification logs:
   * For any frame containing `suspected_disease_cell`: record physical **matchstick ropiness test** (AFB negative/positive), **odor check**, and **COLOSS 300-bee alcohol/soap wash** count.
   * For `egg` macro shots: apiarist physically confirms eggs with naked eye/hand lens on the comb before snapping the photo.

### 4.2 Target Kenyan Seed Dataset Allocation

| Dataset Slice | Target Volume | Stratification Requirements |
| --- | --- | --- |
| **Stage 2A Cell-Center Detection** | `300` full & macro comb photos (`~90,000` cell centers) | Equal split across `Langstroth`, `KTBH`, and `Log` hives; balanced across fresh pale wax, medium amber wax, and dark aged dryland wax. |
| **Stage 2B 7-Class Cell Crops** | `35,000` verified `64×64` cell crops (minimum `2,000` `egg` and `1,500` `suspected_disease_cell` crops) | Drawn from `≥ 25` distinct hives across `≥ 4` apiaries so 5-fold Apiary/Hive-Disjoint CV leaves zero background or wax-color leakage. |
| **Hard Negative Sub-Set** | `3,000` targeted confuser crops | Wet nectar glints labeled `nectar_honey_cell`, propolis specks on dark wax labeled `empty`, and hygienically uncapped healthy pupae. |

### 4.3 Semi-Automated 3-Pass Annotation Workflow (CVAT / Label Studio)

1. **Pass 1 — Geometric Pre-Labeling:** Run an initial cell-center detector (or local Sobel/Hough hex-grid initializer) to propose `(cx, cy, radius_px)` circles across the frame; automatically mask out Stage-1 bee boxes.
2. **Pass 2 — Rapid Class Painting (Trained Technician):** Annotator corrects shifted centers on KTBH transition zones, paints bulk regions (`healthy_capped_brood`, `nectar_honey_cell`, `empty`), and individually inspects every `egg`, `healthy_larva`, `pollen_cell`, and `suspected_disease_cell` at `300%` zoom. Any dark/angled cell floor is tagged `unreadable_parallax_or_shadow`.
3. **Pass 3 — Senior Apiarist QA & Inter-Annotator Audit:**
   * `100%` of `egg` and `suspected_disease_cell` labels undergo dual review by a senior apiarist.
   * `10%` of all frames are double-labeled blindly to enforce **Cohen's Kappa $\kappa \ge 0.85$ overall** and **$\kappa \ge 0.80$** on `egg` and `suspected_disease_cell`. Batches failing $\kappa$ return for re-calibration before merging into training splits.

### 4.4 Annotation Export Schema (JSONL per Frame)

```json
{
  "image_id": "kbz_ktbh_042_20261209_macro_03",
  "apiary_id": "muombe_estate_01",
  "hive_id": "KBZ-KTBH-042",
  "hive_type": "ktbh",
  "lighting_bucket": "shade",
  "capture_mode": "macro",
  "image_width": 4000,
  "image_height": 3000,
  "calibrated_px_per_mm": 10.4,
  "physical_ground_truth": {
    "eggs_seen_by_apiarist": true,
    "matchstick_ropiness_positive": false,
    "coloss_300bee_wash_mites": 4
  },
  "cells": [
    {
      "cx": 1984.5,
      "cy": 1492.0,
      "radius_px": 25.5,
      "label": "egg",
      "sub_label": "single_centered_egg",
      "inside_parallax_cone": true
    },
    {
      "cx": 2036.0,
      "cy": 1490.5,
      "radius_px": 25.4,
      "label": "suspected_disease_cell",
      "sub_label": "perforated_or_sunken_capping",
      "inside_parallax_cone": true
    },
    {
      "cx": 412.0,
      "cy": 380.0,
      "radius_px": 24.8,
      "label": "unreadable_parallax_or_shadow",
      "sub_label": null,
      "inside_parallax_cone": false
    }
  ]
}
```

---

## 5. Training, Calibration & Production Release Gates

### 5.1 Training & Augmentation Recipe (`comb_cell_cls_v3`)

* **Splits:** Strict **5-Fold Apiary/Hive-Disjoint CV** (zero cells or frames from validation hives in training or Static INT8 calibration subsets).
* **Loss:** Class-balanced **Multi-Class Focal Loss** ($\gamma = 2.0$, effective-number inverse class weights $\beta = 0.999$, label smoothing `0.03`) prioritizing `egg` and `suspected_disease_cell`.
* **Cell-Safe Augmentations:** Full `360°` random rotation and horizontal/vertical flips (hexagonal comb is rotation-invariant), mild brightness/contrast jitter (`0.75×–1.25×`), JPEG quality `60–95`, and light CMOS noise (`σ = 0.03`). **Avoid heavy random erasing** inside the central `40%` of `64×64` crops so `1.5 mm` eggs are never erased while retaining the `egg` label.
* **Calibration:** Fit post-hoc **Temperature Scaling (`T`)** strictly on held-out calibration hives; verify strictly reduced **Multiclass Brier Score** and **10-bin ECE `≤ 0.04`**.

### 5.2 Hard Production Release Gates (PRD-02 / PRD-03 / PRD-06 Aligned)

| Stage / Metric | Hard Release Threshold | Verification Protocol |
| --- | --- | --- |
| **Stage 2A Cell Center Detection** | Recall `≥ 0.94`, Center Error `≤ 0.15 × radius` | Held-out Kenyan `KTBH` + `Log` + `Langstroth` test frames |
| **Scale Auto-Calibration (`px/mm`)** | MAE `≤ 6%` vs. physical millimeter ruler | Tested across 20 ruler-calibrated Kenyan comb photos |
| **Stage 2B Macro-F1 (All 7 Classes)** | `≥ 0.90` | Mean across 5 Apiary/Hive-Disjoint folds |
| **`egg` Precision @ `prob ≥ 0.80`** | `≥ 0.92` (Recall `≥ 0.82`) | Evaluated inside central 60% cone on macro (`≥ 8.0 px/mm`) test frames + wet-nectar hard negatives |
| **`suspected_disease_cell` Recall / Precision** | Recall `≥ 0.88`, Precision `≥ 0.85` | Evaluated on verified physical lesion + hygienic uncapping hard-negative set |
| **Calibration (10-bin ECE & Brier)** | `ECE ≤ 0.04`, Brier strictly improved post-`T` | Held-out calibration hives (`metrics.py`) |
| **Static INT8 QDQ Fidelity & Latency** | Macro-F1 drop `≤ 1.0%`; `≤ 50 ms` / 1,000 cells (server/Jetson) | Benchmarked via `quantize_static_int8.py` |

### 5.3 Codebase Integration Map

* **Stage 2A + 2B Runtime Inference (`cell_predictor`):** `ml/beehealth_ai/beehealth/cell_analyzer.py` — implements `predict_cells(comb_rgb: np.ndarray, bee_boxes: Sequence[DetectionBox]) -> List[CellPrediction]` and plugs directly into `svc.edge_runner.cell_predictor` inside `POST /api/v1/ai/triage/comb-photo`.
* **Resolution, Parallax & Deduplication Gate:** `ml/beehealth_ai/beehealth/framesense_dots.py` (`build_framesense_dots`).
* **Interactive Layer-2 Dot Rendering & Tap-to-Verify:** `src/components/beeyield/lovable_ai/FrameSenseDotOverlay.tsx`.
