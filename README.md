# BeeYield — Precision Apiculture, Pollination & Colony Health Platform

> Peer-reviewed bioacoustics (**BeeSound v4.0**), clinical apiculture computer vision (**BeeVision**), **Ceba AI** operational co-pilot, IoT-guided precision pollination, and end-to-end QR honey traceability — anchored in Kibwezi, Makueni County, Kenya.

**Live Platform:** [www.beeyield.com](https://www.beeyield.com) · **Contact:** [info@beeyield.com](mailto:info@beeyield.com)

---

## Platform Overview

BeeYield bridges apiculture science, agricultural pollination ecology, and edge AI telemetry across East Africa's arid and semi-arid lands (ASALs). By uniting on-device acoustic diagnostics, clinical comb vision, per-hive longitudinal baselines, and our **Frames-Per-Acre** pollination model, BeeYield raises crop yields while protecting *Apis mellifera scutellata* colonies and guaranteeing 100% traceable raw honey.

---

## Core Scientific & AI Systems

### 1. BeeSound v4.0 — Zero-WASM On-Device Bioacoustics (`cnn2d-edge`)
- **Edge Runtime**: [src/lib/bee-sound-runtime.ts](src/lib/bee-sound-runtime.ts) + [src/lib/bee-sound.ts](src/lib/bee-sound.ts) + [api/_acoustic_edge.py](api/_acoustic_edge.py)
- **Compiled Weights**: [public/models/beesound_v3_ensemble.json](public/models/beesound_v3_ensemble.json) (`4.0.0-cnn2d-tbon`, ~220 KB, ~3 ms/window in pure `Float32Array` TypeScript with zero WASM overhead)
- **Architecture**:
  - **2D Log-Mel Spectrogram CNN** (`32×32` gain-invariant log-mel patch over `100 Hz – 8 kHz` Butterworth-bandpassed audio, `22,050 Hz` mono, 4-block folded Conv2d+ReLU+MaxPool+GAP+Linear) blended with calibrated 13-D MLP, balanced Multinomial Logistic Regression, and domain-conditioned Gaussian priors.
  - **TBON-Trained Bee vs. Non-Bee Gate**: Trained on `13,792` ground-truth clips (`10,334` bee vs. `3,458` wind/voice/noise from `TBON.h5`, LOHO PR-AUC **`78.0%`**).
  - **Trained on BeeTogether HDF5 Ground Truth** (`SBCM.h5`, `NUHIVE.h5`, `TBON.h5` — `40,000` 1:1:1:1 balanced clips across `Healthy`, `Queenless`, `Swarming`, `Stressed`, strictly evaluated under hive-disjoint LOHO CV with temperature scaling, **ECE `0.041`**).
- **Peer-Reviewed Acoustic Biomarkers & Evidence Tiers**:
  - **Tier A (Validated Acoustics)**: OSBH `500/250 Hz` queen-missing ratio (`≥0.60`; *Terenzi et al. 2020*, *Nolasco et al. 2019*), queen piping tooting (`320–550 Hz`) & quacking (`200–355 Hz`) overtone SED (*Michelsen et al. 1986*, *Ferrari et al. 2008*), defensive hissing (`1.5–8 kHz`), and per-hive diurnal baseline drift (`≥2.0σ`).
  - **Tier B (Confounders)**: Midday heatwave thermoregulation fanning (`≥31°C`), *A. m. scutellata* `+25–35 Hz` wingbeat shift (*Hepburn & Radloff 1998*), and Kenyan Top-Bar / Log Hive cavity damping.
  - **Tier C (Active-Learning Physical Verification)**: Never claims to diagnose Varroa/AFB/EFB/Nosema from sound alone; verified physical findings sync to `public.acoustic_ground_truth_labels` for East African LOHO retraining.
  - **1-Click Export**: Download timestamped Markdown scientific acoustic field reports (`.md`).

### 2. BeeVision (BeeImage) — Clinical Photo Triage & Optical Comb Diagnostics
- **Component**: [src/components/beeyield/lovable_ai/PhotoTriageView.tsx](src/components/beeyield/lovable_ai/PhotoTriageView.tsx) & [backend/app/services/image_analysis_service.py](backend/app/services/image_analysis_service.py)
- **6 Clinical Modes (English & Swahili)**:
  1. **Brood & Disease Triage**: *Varroa destructor*, DWV, AFB (*Paenibacillus larvae*), EFB (*Melissococcus plutonius*), Chalkbrood, Sacbrood, spotty brood (*COLOSS BEEBOOK — Dietemann et al. 2013*; *Genersch 2010*; *WOAH Terrestrial Manual*).
  2. **Pests & Predators**: Wax moth (*Galleria mellonella*), Small Hive Beetle (*Aethina tumida*; *Neumann et al. 2016*), safari ants (*siafu*), termites, honey badger (*ICIPE mechanical biosecurity*).
  3. **Queen Biology & Colony Strength**: Swarm vs. supersedure/emergency cells, laying-worker diagnostics, frames-of-bees estimation.
  4. **Comb & Honey Readiness (KEBS / EAS 36 & Codex CXS 12-1981)**: `≥75%` capped cell check, moisture `≤18.5–20%`, cold extraction (`<35°C`, HMF `≤40 mg/kg`), and BeeYield's **50/50 Ethical Harvest Rule**.
  5. **Floral Phenology & Pollination Stage**: `10–15%` anthesis placement trigger, frames-per-acre density, and mandatory `48h` bloom spray-safety guidance (*Delaplane & Mayer 2000*; *Garibaldi et al. 2013*).
  6. **Pollen & Forage Palynology**: East African botanical family mapping & polyfloral protein diversity.
- **Built-In Clinical Field Tools**:
  - **Optical Quality & Abstention Gate** (Sharpness / Luminance scoring before diagnosis).
  - **Interactive COLOSS 300-Bee Varroa Mite Wash Calculator** (`≥2–3%` economic injury threshold per *Rosenkranz et al. 2010*).
  - **Honey-Flow Safety Lock (`Honey Supers On`)**: Enforces zero synthetic acaricides during nectar flow.
  - **Cross-Modal Handoff (`Run in Ceba AI`)** & **1-Click `.md` Report Export**.

### 3. Ceba AI — Multi-Modal Apiculture Co-Pilot
- **Gemini Primary** (`api/_beegpt.py`, `backend/app/services/beegpt_public_service.py`) with resilient multi-provider fallback.
- **In-Container Chat History Dropdown** across all Ceba AI surfaces.
- **Actionable Dashboard Notifications**: Clicking any header notification or alert event automatically opens Ceba AI and runs a prioritized, step-by-step field action checklist.

---

## Precision Pollination Modeling (Frames-Per-Acre)

| Crop | Bee Dependence | Stocking Density | Pollination & Agronomic Mechanism |
| :--- | :--- | :--- | :--- |
| **Sunflower** (*Helianthus annuus*) | High (65% – 100%) | 1.5 – 3 Hives / Acre | Cross-row foraging flights maximize seed set and oil concentration. |
| **Avocado** (*Persea americana*) | High (80%+) | 2 – 4 Hives / Acre | Synchronizes with Type A & B flowering phases for uniform fruit set. |
| **Watermelon** (*Citrullus lanatus*) | High (70%+) | 1.5 – 2.5 Hives / Acre | 8–12 morning visits per female flower for symmetrical fruit development. |
| **Macadamia** (*Macadamia integrifolia*) | Moderate–High (60%+) | 2 – 3 Hives / Acre | Concentrated raceme visits improve nut retention and kernel grade. |
| **Coffee** (*Coffea arabica / canephora*) | Supplemental (25% – 40%) | 1 – 2 Hives / Acre | Cross-pollination increases berry weight and uniform ripening. |
| **Mango** (*Mangifera indica*) | Moderate (50%+) | 1 – 2 Hives / Acre | Enhances hermaphroditic panicle set and reduces premature fruit drop. |
| **Green Grams & Legumes** | Moderate (30%+) | 1 – 2 Hives / Acre | Tripping of keeled flowers raises pod set and uniform seed sizing. |

* **Core Forage Radius**: `2.0 km` (optimal net caloric intake) · **Max Radius**: `5.0 km` (dearth & pesticide-buffer modeling).

---

## Honey Purity, Feeding Science & QR Traceability

- **KEBS / EAS 36 Honey Purity**: Moisture `<18.5%` (max `20%`), cold-extracted `<35°C`, HMF `≤40 mg/kg`, full hive-to-jar QR provenance (`/traceability`, `/verify/:code`).
- **Colony Feeding Ratios**: `1:1` (weight-to-weight) spring buildup syrup; `2:1` dense dearth reserve — mixed off heat to prevent HMF toxicity, strictly prohibited during active honey flow.

---

## Architecture & Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Recharts, Leaflet |
| **Edge & Serverless API** | Vercel Python FastAPI (`api/index.py`, `api/_acoustic_edge.py`, `api/_beegpt.py`, `api/_admin_beeyield.py`) + Edge Markdown Middleware (`middleware.ts`) |
| **Backend & Native DSP** | FastAPI (`backend/`), Rust (`backend/beeyield_core`), PyTorch / scikit-learn Kaggle Cloud trainers (`research/kaggle/`) |
| **Database & Auth** | Supabase (PostgreSQL + RLS + Google OAuth + Email Verification + Storage) |
| **Agent Readiness** | `public/llms.txt`, `public/index.md` (`Accept: text/markdown`), WebMCP (`src/lib/webmcp.ts`), `public/.well-known/mcp/server-card.json`, JSON-LD schemas |

---

## Local Development

```powershell
# 1. Install frontend dependencies
pnpm install

# 2. Copy environment template and configure keys
Copy-Item .env.example .env

# 3. Run frontend dev server (http://127.0.0.1:5173)
pnpm run dev:frontend

# 4. Type-check & lint
pnpm run type-check
pnpm run lint

# 5. Production build (Vite + prerender)
pnpm run build
```

---

## Field Operations & Contact

* **Regional Research Center**: BeeYield Farm, Kibwezi, Makueni County, Kenya
* **Website**: [https://www.beeyield.com](https://www.beeyield.com)
* **Email**: [info@beeyield.com](mailto:info@beeyield.com) · **Phone**: `+254 742 004 187`
