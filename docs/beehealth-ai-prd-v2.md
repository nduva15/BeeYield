# BeeHealthAI — Scientific Product Requirements Document (PRD v2.0)

## 1. Document Control
- **Product Name:** BeeHealthAI — Scientifically Validated Image-Based Bee Disease & Health Classification System
- **Version:** 2.0
- **Location:** `ml/beehealth_ai/` (integrated with BeeYield backend & `ImageAnalysisView`)
- **Primary Dataset Foundation:** BeeImage Dataset (Jenny Yang, 2018; ~5,172 labeled bee images) and public annotated *Varroa destructor* bounding-box datasets
- **Status:** Production-oriented, reproducible ML package implemented

## 2. Locked 6-Class BeeImage Taxonomy

| Class ID | Canonical Label | BeeImage CSV Value | Field Significance |
| :---: | :--- | :--- | :--- |
| 0 | `healthy` | `healthy` | Active, morphologically normal honey bee |
| 1 | `varroa_small_hive_beetles` | `varroa, small hive beetles` | Moderate-to-heavy *Varroa* / hive beetle infestation |
| 2 | `ant_problems` | `ant problems` | External ant intrusion stress (common in East Africa) |
| 3 | `few_varroa_hive_beetles` | `few varroa, hive beetles` | Early/low-level mite or hive beetle presence |
| 4 | `hive_being_robbed` | `hive being robbed` | Acute robbing stress at entrance (minority class) |
| 5 | `missing_queen` | `missing queen` | Colony-level queenless stress cohort (minority class) |

## 3. Quantitative Scientific Success Criteria (Mandatory Reporting)
All reported numbers **must** come from **stratified 5-fold cross-validation** (fixed seed `42`, saved fold manifests):

- **Weighted F1-score:** ≥ `0.97`
- **Overall Accuracy:** ≥ `0.98` (benchmarking against published VGG-19 98.65%, EfficientNetV2-S ≈98.55%, Swin Transformer 98.74% / 98.75% weighted F1)
- **Per-Class F1:** ≥ `0.85` across all 6 classes (explicitly tracking minority classes: `missing_queen`, `hive_being_robbed`, `few_varroa_hive_beetles`)
- **Calibration:** 10-bin Expected Calibration Error (ECE) reported alongside temperature scaling
- **Latency:** `< 200 ms` / image on modern GPU; `< 1000 ms` / image on CPU (ONNX Runtime)
- **Optional YOLO Varroa Branch:** `mAP@0.5 ≥ 0.90` on public annotated *Varroa* detection sets

## 4. Scientific Boundaries & Limitations Disclosure
- High stratified CV performance on the BeeImage laboratory/controlled entrance dataset **does not** guarantee identical field accuracy across East African *Apis mellifera scutellata* colonies, Kenyan Top-Bar Hives, variable sunlight, or smartphone motion blur without local fine-tuning and external validation.
- BeeHealthAI is a **decision-support screening tool** and does not replace physical brood inspections, 300-bee alcohol/sugar washes, or veterinary apicultural diagnosis.
