# PRD-01: BeeVision Optical Quality, OOD & Multi-Spectral Capture Pipeline (BV-OPT-v3.0)

**Status:** Active Specification  
**Scope:** On-device image acquisition, illumination control, optical quality gating, and Out-of-Distribution (OOD) rejection for both fixed entrance IoT cameras and farmer smartphones.

---

## 1. Problem & Scientific Rationale

Standard RGB hive cameras suffer from three failure modes in dryland East African field deployments:
1. **Resolution-Dependent Blur Metrics:** Raw Laplacian variance shifts drastically across smartphone camera resolutions (12 MP vs. 48 MP) and comb cell textures, causing inconsistent rejections.
2. **Low Chromatic Contrast of *Varroa destructor*:** Reddish-brown phoretic mites blend into the dark tergites of *Apis mellifera scutellata* and aged dryland beeswax under broad-spectrum sunlight. Multi-spectral illumination studies (Bjerge et al., 2019) demonstrate significantly improved separation of *Varroa* mites from bee cuticles under controlled narrow-band green (`525 nm`) / near-IR (`780–850 nm`) wavelengths.
3. **Specular Glare & Non-Hive Inputs:** Direct midday sunlight reflecting off uncapped wet nectar produces saturated highlights (`> 248`) that mimic chalkbrood mummies or eggs; accidental shots of soil, wooden lids, or gloves generate silent false positives without an OOD filter.

---

## 2. Core Scientifically Proven Features

1. **Resolution-Normalized Central-70% ROI Tenengrad Sharpness:** Downscale the short edge to `512 px` before computing Tenengrad gradient energy (`mean(gx² + gy²)`) inside the central `70%` ROI.
2. **Specular Glare, Shadow Clipping & `64×64` Tile Michelson Contrast:** Measure exact pixel fraction saturated above `248` (wet-nectar glare) or crushed below `10` (deep comb shadow), plus local `64×64` tile Michelson contrast and luminance spread to flag harsh partial shade across KTBH/Langstroth frames.
3. **Lightweight Bee/Comb OOD Gate:** Ultra-fast binary gate (`mobilenetv3_small_100` INT8, `<= 8 ms` Pi 4 / `<= 5 ms` browser WASM) separating positive hive scenes (`bee_entrance`, `brood_comb`, `honey_comb`) from hard negatives (`gloves`, `wood_lid`, `grass`, `sky`, `soil`, `empty_frame`).
4. **Multi-Spectral Entrance Capture (Fixed IoT Hardware Option):** Dual-channel LED illumination (diffused white LED + optional narrow-band `780–850 nm` NIR or `525 nm` green band) triggered synchronously during 5-second bursts with fixed-focus `15–20 cm` optics and `<= 1/1000 s` shutter speed.
5. **Actionable Bilingual Capture Coaching (EN / SW):** Exact physical remediation returned on every failed frame (e.g., `"Too much glare on wet nectar — angle frame 30° away from sun"` / `"Mwanga mkali kwenye asali — geuza fremu kidogo"`).

---

## 3. Optical Gate Decision Matrix

| Gate Tier | Normalized Tenengrad (Central 70% ROI) | Clipped Pixels (`>248` or `<10`) | OOD Bee/Comb Prob | Permitted Downstream Action |
|---|---|---|---|---|
| **Tier 1: Optimal** | `>= 60` | `<= 8%` | `>= 0.75` | Full disease alerting, *Varroa* counting, brood solidity, baseline updates |
| **Tier 2: Fair** | `38 – 59` | `8% – 12%` | `>= 0.65` | Advisory display only; automated alerts blocked unless confirmed across `>= 3` frames or corroborated by Edge Sound |
| **Tier 3: Rejected** | `< 38` | `> 12%` | `< 0.65` | Block all disease inference; trigger specific re-shoot guidance |

---

## 4. Acceptance Criteria & Implemented Codebase

- **OOD Rejection Rate:** `>= 98%` rejection of non-hive background images at `<= 1%` false rejection of valid brood/entrance frames.
- **Cross-Device Consistency:** Tenengrad pass/fail agreement `>= 95%` across budget Android devices (Tecno/Infinix 8–13 MP), high-end smartphones, and Pi Camera Module 3.
- **Latency:** Total optical gate + OOD latency `<= 20 ms` on Pi 4 CPU and `<= 15 ms` in mobile browser.
- **Implementation:** `ml/beehealth_ai/beehealth/optical_gate.py`, `src/lib/ceba-image-utils.ts`, `src/components/beeyield/lovable_ai/PhotoTriageView.tsx`, `ml/tests/test_multimodal_edge_gates.py`.
