# Multi-Source Bee Counter Research Synthesis & Architecture Specification

**Project:** Honeybee / CEBA Comb Image Analysis & Bee Counter Integration  
**Date:** 2026-12-20  
**Workstream:** R2 (Multi-Source Bee Counter Research & Model) & R3 (Minimal Code & Storage Footprint)  
**Primary References:** `docs/PRD_15_FRAMESENSE_3PASS_WHATSAPP_VISION.md` (`FS-3PASS-v4.0`), `docs/PRD_BEEVISION_V3_IMAGE_INTELLIGENCE.md` (`BV-PRD-V3-IMG`), `docs/FRAMESENSE_LAYER2_CELL_SPEC.md` (`FS-CELL-v3.0`)

---

## 1. Executive Summary

Automated adult *Apis mellifera* counting on open brood and honey frames is fundamentally distinct from both **comb-cell counting** and **hive-entrance traffic counting**. Comb frames present dense, touching, and partially occluded bees walking over heterogeneous wax (from pale new comb to dark aged East African *A. m. scutellata* propolis-stained comb), frequently photographed on mid-range smartphones and transmitted over WhatsApp.

Synthesizing findings across web ecosystems, open-source GitHub repositories, peer-reviewed academic literature, clean-room public datasets, and BeeYield's internal PRDs establishes three core design mandates:

1. **Spatial Grounding + Density Calibration Over Naive Global Regression or Heavy Torch Stacks:**  
   In production serverless/CPU environments lacking `torch`, `ultralytics`, or `onnxruntime` (and subject to tight storage ceilings), a two-tier architecture is optimal:
   - **Tier 1 (Zero-Dependency Pure NumPy + Pillow Engine):** Scale-normalized spatial bee-body peak/blob localization (producing spatial `(x, y)` centroids, normalized boxes, and `bee_occlusion_mask` polygons for FrameSense Layer 2) paired with a compact Ridge/MLP density & count calibrator (`bee_counter_v1.json <= 500 KB`).
   - **Tier 2 (Optional Pass-Through Hook):** Seamless pass-through for `YOLO11n-P2` / `YOLOX` ONNX Pass-2 detections (`pass2_adult_bee_yolo11n_p2.int8.onnx`) when deployed on GPU/ONNX inference nodes.
2. **Preprocessing Isolation (`PRD-15` §2.1):** Global CLAHE **must never** run before Pass 1 (comb cells) or Pass 2 (adult bees), because global contrast stretching collapses larval classification accuracy by `-25.3 pp` (`88.5% -> 63.2%`). Adult bee counting operates strictly on **Raw RGB**.
3. **Strict Clean-Room Licensing & Leakage Governance (`BV-PRD-V3-IMG`):** Only `MIT`, `Apache-2.0`, `CC-BY-4.0`, `CC0-1.0`, and `BeeYield-Proprietary` datasets are eligible for production weights (`GPL-3.0`, `CC-BY-NC-4.0`, and `AGPL-3.0` sources are strictly excluded). Training and evaluation must enforce `SHA-256` + `dHash <= 4` deduplication and sequence/hive-disjoint splits.

---

## 2. Web Sources & Open-Source GitHub Repositories

Computer vision repositories for apiculture cluster into **(A) adult bees on comb/observation frames**, **(B) comb cells**, and **(C) hive-entrance traffic**. Only Group A (and transferable crowd-counting architectures) directly solves full-frame adult bee census.

| Project / Repository | Verified URL / DOI | Architecture & Method | Reported Benchmark Metrics | Footprint & License |
| :--- | :--- | :--- | :--- | :--- |
| **OIST DenseObjectDetection** (Bozek et al., CVPR 2018 / *Nat. Commun.* 2021) | https://github.com/oist/DenseObjectDetection <br> https://github.com/kasiabozek/bee_tracking | Pruned U-Net dense segmentation + body orientation vector field | **TPR ~96%**, **FPR ~14%**, position error **~7–10%** of body width, orientation error **~10°–12°** | Research TF/PyTorch checkpoints; **MIT** |
| **Part-Level Bee Detection** (Tsuruta, Ohara & Hasegawa, *SN Comput. Sci.* 2026) | https://github.com/tsurutana/partlevel_bee_detection <br> https://doi.org/10.1007/s42979-026-05189-w | YOLOv11 & SSD (288px) on `wholebody`, `abdomen`, `head` + **Hungarian matching** | Abdomen detector consistently outperforms whole-body & head in crowded frames; Hungarian fusion boosts recall under occlusion | YOLOv11n/SSD weights (<50 MB); repo test suite ~4 MB |
| **ASUBEE + CSRNet** (Zhong et al., Dec 2025) | https://arxiv.org/abs/2512.11075 <br> https://github.com/leeyeehoo/CSRNet-pytorch | VGG-16 frontend + dilated conv backend continuous density map | **~5% error rate** vs. manual counts on ~400 high-res ASUBEE frames (~1 s/img) | ~16.3M params (~65 MB FP32); upstream `CSRNet-pytorch` **MIT** |
| **CrowdCounting-P2PNet** (Song et al., ICCV 2021) | https://github.com/TencentYoutuResearch/CrowdCounting-P2PNet | Direct point-to-point Hungarian localization (no Gaussian density tuning) | Proven in RoboRoyale comb scans (**MAE 7.64**, **MAPE 3.04%**, **F1 0.93**) | General crowd framework (**Apache-2.0**) |
| **DM-Count** (Wang et al., NeurIPS 2020) | https://github.com/cvlab-stonybrook/DM-Count | Optimal Transport (Wasserstein) distribution-matching density regression | Avoids fixed-sigma Gaussian blur bias in overlapping clusters | General crowd framework (**MIT**) |
| **whoffie/buzzlogic** | https://github.com/whoffie/buzzlogic | Ultralytics YOLO11 detect & seg (bees, queens, drones, varroa, brood/honey) | No peer-reviewed MAE/mAP benchmark in README | YOLO11n ~2.6M params (~5–11 MB); **AGPL-3.0** *(copyleft caution)* |
| **Gratheon/models-bee-detector** | https://github.com/Gratheon/models-bee-detector | Dockerized Ultralytics YOLOv5 (`mattnudi` weights) | Community baseline; no comb-cluster MAE/RMSE benchmark | Heavy Dockerized PyTorch; **GPL-3.0** *(code)*; Roboflow dataset **CC-BY-4.0** |
| **aadhithya/beehive** | https://github.com/aadhithya/beehive | Modified CenterNet (ResNet-18) + ONNX Runtime (`bee_counter.py`) | Primarily entrance/flying bees | ~11M params ONNX checkpoint |
| **OBSS SAHI** | https://github.com/obss/sahi | Tiled/sliced inference + NMM / NMS merging | Reference tiling pattern for high-res frames | **MIT** (pulls Ultralytics if coupled) |

### Scope-Boundary Repositories (Not Adult Comb-Bee Counters)
- **Comb-cell counters:** `AvsThiago/DeepBee-source` (https://github.com/AvsThiago/DeepBee-source), `jakebruce/CombCount` (https://github.com/jakebruce/CombCount), `Gratheon/models-frame-resources`, and **FAIRHiveFrames-1K** (124k+ cell ROIs).
- **Hive-entrance counters:** `Mjrovai/Bee-Counting` (YOLOv8), `vladvroust/bee-yolo-tracking`, `BeeAlarmed/BeeAlarmed` (**GPL-3.0** — excluded).

---

## 3. Academic Literature Review

1. **M3DANet — Li et al. (*Agriculture* [MDPI], 2026, https://doi.org/10.3390/agriculture16121284):**  
   Combines the first 7 stages of **MobileNetV3-Large** (2.095M params, 87.1% smaller than CSRNet) with Multi-Scale Context Encoding (MSCE), Attention-Guided Low-Level Feature Fusion (AGLF), and EMA Teacher–Student semi-supervised consistency. Evaluated on 586 high-res comb images (34,869 point annotations): **MAE 5.201 / RMSE 6.989** (100% labels), **MAE 5.570 / RMSE 7.620** (50% labels), and **MAE 7.003 / RMSE 9.387** (30% labels).
2. **Part-Level Occlusion Fusion — Tsuruta, Ohara & Hasegawa (*SN Computer Science*, 2026, https://doi.org/10.1007/s42979-026-05189-w):**  
   Demonstrates that bees dipping heads into open cells break whole-body detectors; fusing `abdomen` + `head` + `wholebody` detections via Hungarian matching recovers heavily occluded individuals.
3. **RoboRoyale Comb Mosaic Counting — Janota et al. (Zenodo):**  
   Evaluates P2PNet on high-resolution stitched comb mosaics, achieving **MAE = 7.64**, **MAPE = 3.04%**, and **F1 = 0.93**.
4. **Observation-Hive Dense Detection & Orientation — Bozek et al. (*CVPR* 2018, https://arxiv.org/abs/1712.08324; *PLOS Biology / Nat. Commun.* 2021, https://doi.org/10.5281/zenodo.4507648):**  
   Dense 2D CNN keypoint + orientation estimation across >375,000 annotated bee positions achieves **~96% detection accuracy** and **~7% body-width localization error** in crowded observation frames.
5. **BEEHIVE Frame & Bottom Benchmark — Micheli et al. (*Mendeley Data*, 2024, https://doi.org/10.17632/5yz78xxpmy.1):**  
   3,551 labeled commercial-hive frames (`Frame`: 2,057; `Bottom`: 1,494) distinguishing `bee`, `blurred_bee`, and `occluded_bee`.
6. **Entrance & Tunnel Benchmark — Bilík et al. (*Sensors* 2021, https://doi.org/10.3390/s21082764; *arXiv* 2024, https://arxiv.org/abs/2406.08898):**  
   Benchmarks motion-signal, ResNet-50, and YOLO baselines on BUT-1/BUT-2 and establishes that single-stage mite boxes lag bee-level crop classification by ~16 F1 points.
7. **Smartphone Tiling vs. SAHI Overhead — Yániz, Divasón et al. (*Agriculture* 2025, https://doi.org/10.3390/agriculture15090969):**  
   Shows `YOLO11n` achieves $R^2 = 0.98\text{–}0.99$ across unseen smartphones while cautioning against unconstrained SAHI CPU latency on edge/mobile hardware.
8. **Lightness & Origin Confounding — Choi (*Ecological Informatics*, 2026, https://doi.org/10.1016/j.ecoinf.2026.104056):**  
   Proves cross-dataset mixing without CIELAB $L^*$ lightness and acquisition-site audits yields inflated random-split CV via shortcut learning (`|Hedges' g| = 2.48`).

---

## 4. Supervision Strategy Comparison

| Supervision Paradigm | Label Format & Cost | Strengths on Comb Frames | Failure Modes & Mitigations |
| :--- | :--- | :--- | :--- |
| **Full Bounding Boxes** (`YOLO11n-P2`, `YOLOX`, `RT-DETR`) | `(x1, y1, x2, y2)` per bee; highest cost (500–1,500 boxes/frame) | Directly yields boxes for `bee_occlusion_mask` (`PRD-15` inscribed ellipse) and caste labels. | Standard IoU NMS drops overlapping bees unless replaced by NMM/center-distance NMS. Avoid `AGPL-3.0` Ultralytics runtime coupling in closed SaaS (use ONNX export or `Apache-2.0` YOLOX/RT-DETR). |
| **Point / Dot Supervision** (`P2PNet`, `DM-Count`, `FIDT`) | 1 `(cx, cy)` point per bee (3–5× cheaper than boxes) | Excels in dense clusters; box centroids convert trivially to points; immune to box-extent ambiguity. | Requires inferred body radius (`~2.35 × cell_pitch_px`) to construct Layer-2 occlusion masks. |
| **Density-Map & Feature-Calibrated Regression** (`CSRNet`, `M3DANet`, **Pure-NumPy Peak+Density Calibrator**) | Point-derived density map or frame count + spatial peak priors | Handles heavy occlusion; lightweight feature+peak calibrator runs in **pure NumPy + PIL (<50 ms CPU, <500 KB JSON)** without `torch`/`onnxruntime`. | Must pair global/patch features with spatial peak extraction so counts are grounded in actual bee blobs rather than memorizing comb lighting. |
| **Semi-Supervised Consistency** (`M3DANet` EMA Teacher–Student) | 30–50% labeled + 50–70% unlabeled frames | Near-supervised MAE (5.57 vs. 5.20 at 50% labels) for Kenyan field frame expansion. | Needs domain-matched unlabeled comb frames and confidence thresholding to prevent drift. |
| **Weak Frame-Count Only** (`TransCrowd`) | 1 integer per frame | Lowest annotation cost. | High background-memorization risk unless anchored with multi-density spatial peak counts and zero-bee comb negatives. |

**Recommended Strategy for BeeYield:** Train on box/point-annotated public frames converted to exact `(count, spatial_centroids)` supervision, ground Tier-1 inference in **scale-normalized multi-scale spatial blob peaks** (producing explicit `BeeCandidate` centroids/boxes + `coverage_fraction`), and apply a **calibrated Ridge/MLP count & density regressor** fitted across multi-density frames plus empty/uniform negative checks.

---

## 5. Clean-Room Public Dataset & Storage Assessment

| Dataset | Source / DOI / URL | Scale & Annotations | License | Clean-Room Status & Storage Fit |
| :--- | :--- | :--- | :--- | :--- |
| **Part-Level Bee Detection** | https://github.com/tsurutana/partlevel_bee_detection | 6 dense/medium comb test frames + YOLO boxes (`wholebody`, `abdomen`, `head`, `matching`) | Open GitHub academic release | **Approved** (<5 MB total); multi-density comb validation & calibration |
| **BEEHIVE (Micheli et al., 2024)** | https://data.mendeley.com/datasets/5yz78xxpmy (`10.17632/5yz78xxpmy.1`) | 3,551 images (`Frame`: 2,057; `Bottom`: 1,494) with YOLO boxes (`bee`, `blurred_bee`, `occluded_bee`) | **CC-BY-4.0** | **Approved** (subject to `<= 300 MB` archive pre-flight & temp cleanup) |
| **Honeybee Positions (OIST Bozek et al.)** | https://www.kaggle.com/datasets/the-collector/honeybee-positions / https://doi.org/10.5281/zenodo.4507648 | 720 comb frames (1024×1024), >375k `(x, y, angle)` annotations | **MIT / CC-BY-4.0** | **Approved** (requires strict sequence-disjoint split & `<= 300 MB` stream guard) |
| **Roboflow `bee-counting-utltw`** | https://universe.roboflow.com (`beecounting/bee-counting-utltw`) | ~1,473+ frames, YOLO/COCO `bee` boxes | **CC-BY-4.0** | **Approved** (lightweight REST resized download; requires `SHA-256` + `dHash` dedup) |
| **SCIBee Entrance Corridor** | https://doi.org/10.21227/gwm7-m820 | 1,879 images (640×480), COCO bboxes | **CC-BY-4.0** | **Approved** (auxiliary entrance domain only) |
| **FAIRHiveFrames-1K** | https://doi.org/10.5281/zenodo.19241078 (`10.3390/s26082518`) | 1,265 frames, 124k+ **cell** ROIs (no adult bee labels) | **CC-BY-4.0** | **Approved** as bee-free comb negative/background source |
| **BeeImage (Local Kaggle Cache)** | `jenny18/honey-bee-annotated-images` (`versions/2`) | 5,172 single-bee / sparse crops (`count = 1`) | Kaggle open research dataset | **Local 0 MB download**; sparse anchor & negative-background contrast calibration (research/calibration only, not standalone commercial training) |
| *BeeAlarmed / BeeDataset* | https://github.com/BeeAlarmed/BeeDataset | ~7,500 green-bg entrance crops | **GPL-3.0** | **REJECTED** (copyleft license hazard) |
| *thehiveisreal* | `hf.co/datasets/mrkschtr/thehiveisreal` | Fixed entrance videos | **CC-BY-NC-4.0** | **REJECTED** (non-commercial restriction) |
| *Gratheon runtime weights* | `Gratheon/models-*` | YOLOv5 Docker weights | **AGPL-3.0 / GPL-3.0** | **REJECTED** (copyleft weight contamination) |

---

## 6. Repository PRDs & Runtime Constraints Alignment

1. **`docs/PRD_15_FRAMESENSE_3PASS_WHATSAPP_VISION.md` (`FS-3PASS-v4.0`):**
   - Pass 2 (`adult_bee`) runs strictly on **Raw RGB** (`clahe_aug_prob = 0.0`) and generates the inscribed-ellipse `bee_occlusion_mask` (`rx = 0.45*w, ry = 0.45*h`) used to drop occluded cells from Pass 1 brood solidity calculations.
   - Layer-2 WhatsApp rendering uses `#00E5FF` cyan centroid rings + `#FFFFFF` center dots (`bee_render_style="centroid"`, reserving full boxes for `queen_bee`), top header badge (`Bees: {bees:,}`), and `max_dim=1280`, `quality=82`, `<= 400 KB` JPEG output.
   - Target Pass 2 accuracy gates: **`bee_count_mae_pct_max <= 6.0%`** (`ml/beehealth_ai/configs/pass2_adult_bee_yolo11n_p2.yaml`), `PRD-15` target **`MAE <= 5%`**, $R^2 \ge 0.95$.
2. **`docs/PRD_BEEVISION_V3_IMAGE_INTELLIGENCE.md` (`BV-PRD-V3-IMG`):**
   - **Zero fabrication:** Never emit synthetic bees on uniform/blank images or Tier-3 optically rejected frames (`optical_quality["tier"] == "rejected"`).
   - **Anti-leakage:** Enforce `SHA-256` exact dedup + `dHash <= 4` near-duplicate removal and sequence/hive-grouped splits.
3. **`docs/FRAMESENSE_LAYER2_CELL_SPEC.md` (`FS-CELL-v3.0`):**
   - East African *A. m. scutellata* cell pitch `4.9 mm` (`SCUTELLATA_CELL_PITCH_MM`) and worker body length `11.5 mm` (`SCUTELLATA_WORKER_LENGTH_MM`), yielding natural body-to-cell ratio `11.5 / 4.9 ≈ 2.35×`.
4. **Workspace Runtime & Storage Constraints:**
   - Vercel `api/requirements.txt` contains zero `numpy`/`Pillow`/`torch`/`onnxruntime` — heavy CV executes in `services/ml-api` or `backend/`.
   - Local `C:` drive has limited free disk space (~1–2.4 GB); `train_bee_counter.py` must run on `C:\Python313\python.exe` (NumPy + PIL + `sklearn`, zero `torch`), enforce `Content-Length <= 300 MB` + `shutil.disk_usage >= 250 MB` free guards, use ephemeral `tempfile.TemporaryDirectory()` cleaned in `try...finally`, and commit only `bee_counter_v1.json <= 500 KB` and `bee_counter_eval_report.json <= 100 KB`.

---

## 7. Concrete Engineering Blueprint

1. **`ml/beehealth_ai/beehealth/bee_counter.py` (`<= 250` lines, pure NumPy + PIL):**
   - **Stage A (Zero-Fabrication & Optical Texture Guard):** Rejects uniform/blank/low-variance frames (`luma_std < 3.0` or zero dynamic range) immediately with `bee_count=0`, `candidates=[]`, `coverage_fraction=0.0`.
   - **Stage B (Scale-Normalized Spatial Blob Localization):** Downscales to `max_work_dim` (default `1024`), estimates bee-body scale from `px_per_mm` (`11.5 mm × px_per_mm`, fallback adaptive multi-scale radius), computes an elongated dark-body + warm-thorax response map suppressed against periodic comb-lattice ripples, extracts local maxima with distance-based NMS, and emits `BeeCandidate` boxes/centroids + `coverage_fraction` + `bee_density_per_dm2` (when `px_per_mm` or comb area is known).
   - **Stage C (Calibrated Density & Count Corrector):** Loads `ml/beehealth_ai/weights/bee_counter_v1.json` (standardized linear/Ridge/MLP weights in pure NumPy), combines raw spatial candidate count with multi-scale contrast, dark-thorax occupancy, and periodic texture suppression features to output calibrated `bee_count`, calibrated `confidence`, and `is_calibrated=True`.
   - **Stage D (Tier-2 Pass-Through Hook):** Accepts optional `tier2_detections` (from `pass2_adult_bee_yolo11n_p2.int8.onnx` or injected detector callbacks), returning `method="yolo_p2_pass2"` while preserving the unified `BeeCountResult` contract.
2. **Pipeline Integration:**
   - `ml/beehealth_ai/beehealth/framesense.py`: Invoke `count_bees_in_frame` when `bee_boxes is None` inside `analyze_frame_sense`.
   - `ml/beehealth_ai/beehealth/framesense_v3.py`: Add opt-in `use_bee_counter: bool = False` (preserving existing zero-fabrication unit test defaults while enabling calibrated Pass-2 counts when `use_bee_counter=True`).
   - `backend/app/services/image_analysis_service.py`: Integrate `count_bees_in_frame` strictly gated behind `optical_quality["tier"] != "rejected"` and zero-fabrication safeguards.
