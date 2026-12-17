# PRD-09: Per-User Hourly Weather + Satellite Data Points, Daily Reports, Notification Center & CEBA AI Auto-Training (`BY-DATA-CEBA-v1.0`)

**Status:** Active Engineering Specification  
**Depends On:** `PRD-08` (`BY-SAT-v1.0`), MET Norway (Yr.no) + Open-Meteo Live Weather Stack, BeeYield Dashboard, CEBA AI, Admin Dashboard  
**Strict Hardware Boundary:** **ZERO IoT sensor data points.** Any metric requiring physical in-hive or in-field hardware (internal hive temp, hive weight, entrance bee counter, 24/7 hive microphone, mechanical sprayer telemetry) is explicitly excluded and marked `Not Connected / N/A`.

---

## 1. Executive Goal & Priority Order

1. **User-First Delivery:** Every BeeYield user receives their own **per-hive, hourly (24 h/day)** weather, soil, air-quality, and GPS-anchored satellite/forage data points in plain, easy-to-understand language — stored daily per user as retrievable **Daily Reports**.
2. **Exact GPS & Surrounding Crop/Forage Mapping:** Every hive's exact `(latitude, longitude)` anchors a `250 m` Core Crop Zone and `1,500 m` Primary Forage Ring, mapping surrounding crops, orchards, woodlands, and water bodies plus visual spatial heatmaps.
3. **Complete Weather + Soil Hourly Coverage:** Surface every single live variable from MET Norway (Yr.no) and Open-Meteo (air temp, feels-like, dew point, humidity, VPD, wind 10 m/80 m/gusts/direction, sea-level & surface pressure + 3 h trend, cloud cover total/low/mid/high, visibility, UV, rain/probability, ET₀, soil temperature at `0/6/18/54 cm`, soil moisture at `0–81 cm`, and US EPA AQI pollutants).
4. **Notification Center Delivery:** Automatically push daily report summaries and actionable weather/forage alerts (flight window open, heavy rain, high wind gusts, dry nectar VPD, forage dearth risk) into each user's **Notification Center**.
5. **Automatic CEBA AI Training Pipeline:** Every stored per-user, per-hive hourly data point is automatically ingested into `ceba_training_datapoints` (deduplicated by `(user_id, hive_id, observed_hour)` and strictly scoped to non-sensor environmental + satellite features) to continuously train and ground **CEBA AI**.
6. **Admin Dashboard Visibility:** All per-user daily/hourly data-point counts, hive coverage, satellite freshness, and CEBA AI training queue metrics flow into the **BeeYield Admin Dashboard**.

---

## 2. Scientific Honesty & Hourly Satellite Alignment

| Data Stream | True Physical Cadence | Hourly Representation Rule |
| --- | --- | --- |
| **MET Norway (Yr.no) + Open-Meteo Weather & Soil** | True **hourly** (current conditions 15-min) | Stored natively per hour (`24 rows / hive / day`). |
| **Open-Meteo Air Quality** | True **hourly** | Stored natively per hour (`us_aqi`, `pm2_5`, `pm10`, `o3`, `no2`, `co`, `so2`). |
| **Copernicus Sentinel-2 L2A (10 m NDVI/EVI/NDMI/NDWI)** | Every **2.5 – 5 days** (cloud-masked) | Attached to each hourly hive row with explicit `satellite_scene_date`, `satellite_age_days`, `cloud_cover_pct`, and `satellite_status` (`valid` / `cloud_masked` / `awaiting_cdse_credentials`). Never fabricated. |
| **Surrounding Crop & Forage Map (OSM / ESA WorldCover)** | Exact GPS `250 m` & `1,500 m` rings | Live Overpass land-use/crop/orchard/woodland/water polygons anchored to exact hive GPS `(lat, lon)`. |
| **IoT In-Hive / In-Field Sensors** | Hardware required | **Strictly excluded** (`null` / `No sensor`). Never simulated or estimated. |

---

## 3. Data Schema (Supabase / PostgreSQL)

Migration: `supabase/migrations/20261217_user_hourly_datapoints_and_ceba_training.sql`

1. **`user_hourly_hive_datapoints`** — 24 rows/hive/day per `user_id`, unique on `(user_id, hive_id, observed_hour)`. Stores exact GPS, all weather/soil/AQI fields, satellite forage metadata, and plain-English flight status. Protected by Row Level Security (`auth.uid() = user_id` + admin read).
2. **`user_daily_reports`** — 1 stored daily report per `(user_id, apiary_id, report_date)` summarizing total optimal flight hours, min/max temp, GDD, rain, max wind, ET₀, water balance, soil moisture, satellite forage status, and plain-language farmer guidance.
3. **`ceba_training_datapoints`** — Automatically populated via database trigger (and `/api/v1/ceba/training/ingest`) whenever `user_hourly_hive_datapoints` receives new rows. Stores normalized JSONB feature vectors (`weather`, `soil`, `aqi`, `satellite`, `flight_label`), `training_status` (`queued` / `exported` / `trained`), and zero PII/sensor fabrications.

---

## 4. User-First Dashboard Experience

- **Hourly & Daily Data Hub (`UserHourlyDataHub.tsx`)** rendered in the BeeYield Dashboard (Weather & Pollination views):
  - **24-Hour Plain-Language Timeline:** Every weather & soil variable per hour with simple farmer labels (*"Good bee flight"*, *"Too windy"*, *"Rain — bees inside"*, *"Dry air — fast nectar drying"*).
  - **Exact GPS Crop & Forage Map + Heatmap:** Shows exact hive GPS coordinates, `250 m` core crop ring, `1,500 m` primary forage ring, mapped surrounding crops/trees/water from live GPS lookup, thermal/moisture spatial heatmap grid, and Sentinel-2 NDVI/NDMI status.
  - **Stored Daily Reports:** Browse past daily reports stored for the signed-in user and export CSV/JSON.
  - **Notification Center:** Automatic daily report & alert cards pushed to the header notification bell.
  - **CEBA AI Training Indicator:** Live counter of hourly data points synced to train CEBA AI.
- **Admin Dashboard (`AdminDashboard.tsx`)**:
  - Dedicated **User Daily Data Points & CEBA AI Training** tab/panel displaying per-user hourly/daily data-point volume, hives covered, latest sync timestamp, satellite status, and CEBA training queue health.
