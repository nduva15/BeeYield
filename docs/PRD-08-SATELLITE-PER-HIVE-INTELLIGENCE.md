# PRD-08: Per-Hive Satellite Remote Sensing & Forage Phenology Intelligence (`BY-SAT-v1.0`)

**Status:** Product & Engineering Specification  
**Depends On:** Weather Stack (`MET Norway Yr.no + Open-Meteo`), Apiary/Hive Registry (`apiaries`, `hives` GPS coordinates), Pollination Biophysics (`cropYieldBiophysics.ts`, `pollinationBenchmarks.ts`)  
**Scope:** Per-hive daily satellite-derived vegetation, moisture, bloom, and forage-radius data points — **zero hardware required, zero synthetic/fabricated sensor readings**.

---

## 1. Executive Goal

Give **every individual hive** in a BeeYield apiary a daily, scientifically grounded **remote-sensing data stream** anchored to that hive's exact GPS drop-point (`latitude, longitude`, falling back to its parent apiary's GPS coordinates when hive-level coordinates are not yet pinned).

By combining free/open Earth Observation (EO) satellite imagery with our live **MET Norway (Yr.no) + Open-Meteo** daily weather data, BeeYield multiplies daily per-hive data points for farmers **before a single IoT sensor is installed** — tracking surrounding crop vigor, floral nectar readiness, drought/dearth stress, and bloom synchronization across each hive's actual foraging radius.

---

## 2. Why Per-Hive (Not Just Per-Apiary) Spatial Buffers

Honey bees (*Apis mellifera* & *A. m. scutellata*) forage asymmetrically around their exact hive placement:

| Buffer Ring | Radius from Hive GPS | Ecological Meaning | Primary Use Case |
| --- | --- | --- | --- |
| **Core Pollination Zone** | `0 – 250 m` | Immediate target crop block around the hive drop-point | Orchard/field bloom uniformity, edge-effect detection, verifying hive drop-point placement |
| **Primary Foraging Ring** | `250 m – 1,500 m` | ~70–85% of daily worker foraging trips during active bloom | Crop vigor (`NDVI`/`EVI`), canopy water stress (`NDMI`), competing-bloom detection |
| **Extended Landscape Ring** | `1,500 m – 3,000 m` | Scout & dearth-season foraging range | Forage dearth warning, wildfire/clearing detection, riparian water availability (`NDWI`) |

> **Zero-Guesswork Contract:** If two hives share the same apiary GPS (within `10 m`), the satellite pipeline deduplicates the upstream EO API query by spatial cell (`geohash-7` / `~150 m` or `10 m` pixel centroid) and writes an attributed daily snapshot row per `hive_id` with `coordinate_source = 'hive_gps' | 'apiary_gps'` so provenance is always transparent.

---

## 3. Satellite Data Sources & Daily Per-Hive Data Points

### 3.1 Recommended Open / Low-Cost Satellite Providers
1. **Primary (10 m Resolution, Optical + Moisture):** **Copernicus Sentinel-2 L2A** via [Copernicus Data Space Ecosystem (CDSE) Statistical API](https://dataspace.copernicus.eu/) (free tier for research/development; commercial Sentinel Hub tier for scale). Revisit: **every 5 days** (2.5 days with Sentinel-2A/B/C), interpolated/carried forward with cloud-mask provenance (`scene_age_days`).
2. **Secondary (Daily Cadence, Thermal + Phenology):** **NASA MODIS (MOD09GA / MOD11A1 / MOD13Q1)** or **Sentinel-3 SLSTR** via NASA AppEEARS / Planetary Computer STAC API (100% open). Revisit: **daily** (250 m – 1 km) for Land Surface Temperature (LST) and daily phenology gap-filling when Sentinel-2 is cloud-covered.
3. **Terrain & Land-Cover Baseline (Static/Annual):** **ESA WorldCover 10 m** (cropland, tree cover, shrubland, grassland, water bodies, built-up % within each hive's 1.5 km ring).

### 3.2 Per-Hive Daily Data Points Schema (14 Core Metrics / Hive / Day)

| # | Metric | Formula / Band | Unit | Apiculture & Pollination Value |
| --- | --- | --- | --- | --- |
| 1 | `ndvi_core_250m` | `(B08 - B04) / (B08 + B04)` | `-1..1` | Target crop canopy density & green-up immediately around the hive |
| 2 | `ndvi_forage_1500m` | `(B08 - B04) / (B08 + B04)` | `-1..1` | Overall floral forage biomass across the main foraging zone |
| 3 | `ndvi_delta_14d` | `NDVI(t) - NDVI(t - 14d)` | `Δ` | Positive = active green-up/pre-bloom; Sharp negative = harvest, mowing, or dearth onset |
| 4 | `evi_forage_1500m` | `2.5*(B08-B04)/(B08+6*B04-7.5*B02+1)` | `-1..1` | High-biomass canopy vigor (avoids NDVI saturation in dense coffee/avocado/mango orchards) |
| 5 | `ndmi_canopy_moisture` | `(B08 - B11) / (B08 + B11)` | `-1..1` | Crop canopy water stress — **strong predictor of nectar secretion drop** |
| 6 | `ndwi_surface_water` | `(B03 - B08) / (B03 + B08)` | `-1..1` | Surface water / dam / stream availability within 1.5 km for colony cooling & brood rearing |
| 7 | `yellowness_bloom_index` | `(B03 + B04 - 2*B02) / (B03 + B04 + B02)` | index | Bright yellow/white mass-bloom proxy (sunflower, canola, acacia, citrus flush) |
| 8 | `lai_proxy` | Empirical EVI/Red-Edge (`B05/B06/B07`) | `m²/m²` | Leaf Area Index for shade/microclimate & floral carrying capacity |
| 9 | `lst_day_c` | MODIS / Sentinel-3 thermal band | `°C` | Actual canopy/ground skin temperature (detects orchard heat islands vs. 2 m air temp) |
| 10 | `cropland_share_pct` | ESA WorldCover 10 m (`1500 m` ring) | `%` | Managed crop vs. wild forage ratio (pesticide exposure & competing-bloom context) |
| 11 | `woodland_forage_pct` | ESA WorldCover 10 m (`1500 m` ring) | `%` | Natural tree/shrub nectar buffer (Acacia, Croton, Eucalyptus) during crop off-season |
| 12 | `cloud_cover_pct` | Sentinel-2 SCL cloud mask (`SCL 8,9,10`) | `%` | Quality gate — observations with `> 40%` cloud over the buffer are flagged `cloud_masked` |
| 13 | `scene_age_days` | `today - latest_clear_scene_date` | `days` | Exact freshness of the satellite pass (never pretends a 6-day-old pass is "today") |
| 14 | `forage_dearth_risk` | Derived rule (`ndmi`, `ndvi_delta_14d`, `water_balance_mm`) | `low / moderate / high` | Early warning for supplemental feeding or East African *A. m. scutellata* absconding prevention |

---

## 4. Fusion with Daily Weather (MET Norway + Open-Meteo)

Every hive's daily record joins **Satellite EO** + **Daily Weather** on `(hive_id, date)`:

| Combined Daily Signal | Inputs | Farmer-Readable Insight |
| --- | --- | --- |
| **Nectar Flow Readiness Index** | `ndmi_canopy_moisture` + Open-Meteo `soil_moisture_3_to_9cm` + `vpdKpa` + `water_balance_mm` | Separates *"flowers are dry (water stress)"* from *"bees aren't flying (wind/rain)"* |
| **Bloom Window Sync Score** | `ndvi_delta_14d` + `yellowness_bloom_index` + Open-Meteo cumulative `GDD` | Confirms whether peak bloom aligns with peak **Available Bee Flight Hours (BFH)** |
| **Absconding & Dearth Alert** | `ndvi_delta_14d < -0.08` + `ndmi < 0.05` + 7-day `water_balance_mm < -20 mm` | Triggers early sugar-syrup / pollen-patty / shade-water advisory before colony migration |
| **Hive Drop-Point Audit** | `ndvi_core_250m` vs. `ndvi_forage_1500m` | Flags hives placed in bare/low-vigor zones far from the active blooming canopy |

---

## 5. System Architecture & Data Pipeline

### 5.1 Database Schema (Supabase / PostgreSQL)
```sql
CREATE TABLE IF NOT EXISTS hive_daily_satellite_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hive_id uuid NOT NULL REFERENCES hives(id) ON DELETE CASCADE,
  apiary_id uuid NOT NULL REFERENCES apiaries(id) ON DELETE CASCADE,
  metric_date date NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  coordinate_source text NOT NULL CHECK (coordinate_source IN ('hive_gps', 'apiary_gps')),
  provider text NOT NULL DEFAULT 'sentinel2_l2a',
  scene_date date,
  scene_age_days integer,
  cloud_cover_pct numeric(5,2),
  quality_status text NOT NULL CHECK (quality_status IN ('valid', 'cloud_masked', 'awaiting_pass')),
  ndvi_core_250m numeric(5,4),
  ndvi_forage_1500m numeric(5,4),
  ndvi_delta_14d numeric(5,4),
  evi_forage_1500m numeric(5,4),
  ndmi_canopy_moisture numeric(5,4),
  ndwi_surface_water numeric(5,4),
  yellowness_bloom_index numeric(5,4),
  lst_day_c numeric(5,2),
  cropland_share_pct numeric(5,2),
  woodland_forage_pct numeric(5,2),
  forage_dearth_risk text CHECK (forage_dearth_risk IN ('low', 'moderate', 'high')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (hive_id, metric_date)
);

CREATE INDEX idx_hive_sat_apiary_date ON hive_daily_satellite_metrics (apiary_id, metric_date DESC);
```

### 5.2 Backend Scheduled Worker (`api/` or Supabase Edge Cron)
1. **Daily 04:00 UTC Job**:
   - Reads active hives with valid `(latitude, longitude)` (or parent apiary coordinates).
   - Clusters hives within `150 m` into unique AOI polygons (`250 m` and `1,500 m` circular buffers) to minimize EO API quota.
   - Queries **CDSE / Sentinel Hub Statistical API** for the latest cloud-masked Sentinel-2 L2A pass (`SCL` cloud/shadow pixels excluded).
   - Writes one daily row per `hive_id` into `hive_daily_satellite_metrics` (RLS-protected by user/organization ownership).
2. **API Endpoint (`GET /api/v1/hives/{hive_id}/satellite-daily?days=14`)**:
   - Returns the hive's 14-day satellite timeseries + latest clear-pass metadata (`scene_date`, `scene_age_days`, `cloud_cover_pct`).
   - Returns `quality_status: "awaiting_pass"` when no clear pass exists yet — **never fabricates NDVI values**.

---

## 6. UI / UX Placement & Rollout Phases

- **Per-Hive Card & Pollination Planning Header:** Add a compact **Forage Vigor (`NDVI`) · Canopy Moisture (`NDMI`) · Dearth Risk** pill strip directly alongside the **Daily Pollination Weather Banner**, labeled with `Sentinel-2 · Updated Xd ago`.
- **Phase 1 (Weeks 1–2):** Deploy Supabase migration + `CDSE` OAuth client credentials (`CDSE_CLIENT_ID`, `CDSE_CLIENT_SECRET`) + daily cron worker for Sentinel-2 L2A (`NDVI`, `EVI`, `NDMI`, `NDWI`, cloud mask).
- **Phase 2 (Weeks 3–4):** Add ESA WorldCover 10 m land-cover composition (`cropland_share_pct`, `woodland_forage_pct`) + `ndvi_delta_14d` dearth-risk alerting.
- **Phase 3 (Weeks 5–6):** Add daily MODIS/Sentinel-3 `lst_day_c` thermal canopy stress + per-hive 1.5 km NDVI map overlay.

---

## 7. Guardrails & Scientific Honesty
- **No Fake Satellite Numbers:** If `CDSE` credentials are not configured or cloud cover exceeds `40%`, display `Cloud-masked` or `Awaiting next Sentinel-2 pass` with the exact last clear `scene_date`.
- **No Sensor Impersonation:** Satellite metrics are always badged **Satellite (10 m)** and never presented as in-hive temperature, hive weight, or bee entrance traffic.
