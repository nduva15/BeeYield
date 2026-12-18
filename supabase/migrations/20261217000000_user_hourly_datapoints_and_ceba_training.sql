-- PRD-08 & PRD-09: Per-User Hourly Weather + Soil + Satellite Data Points,
-- Stored Daily Reports, and Automatic CEBA AI Training Pipeline.
-- Strictly excludes IoT sensor metrics (zero hardware fabrication).

CREATE TABLE IF NOT EXISTS public.user_hourly_hive_datapoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  apiary_id text NOT NULL,
  hive_id text NOT NULL,
  hive_name text,
  observed_hour timestamptz NOT NULL,
  report_date date NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  coordinate_source text NOT NULL DEFAULT 'apiary_gps' CHECK (coordinate_source IN ('hive_gps', 'apiary_gps', 'live_gps')),
  weather_source text NOT NULL DEFAULT 'MET Norway (Yr.no) + Open-Meteo',

  -- Weather & Atmosphere (MET Norway + Open-Meteo)
  temp_c numeric(5,2),
  feels_like_c numeric(5,2),
  dewpoint_c numeric(5,2),
  humidity_pct numeric(5,2),
  vpd_kpa numeric(5,3),
  wind_10m_kph numeric(6,2),
  wind_80m_kph numeric(6,2),
  wind_gust_kph numeric(6,2),
  wind_dir text,
  pressure_msl_hpa numeric(7,2),
  surface_pressure_hpa numeric(7,2),
  cloud_pct numeric(5,2),
  visibility_km numeric(6,2),
  precip_mm numeric(6,2),
  rain_prob_pct numeric(5,2),
  et0_mm numeric(6,3),
  uv_index numeric(5,2),
  is_day boolean,
  condition_text text,

  -- Soil Microclimate (Open-Meteo)
  soil_temp_0cm_c numeric(5,2),
  soil_temp_6cm_c numeric(5,2),
  soil_temp_18cm_c numeric(5,2),
  soil_moisture_0_to_1 numeric(5,4),
  soil_moisture_3_to_9 numeric(5,4),
  soil_moisture_9_to_27 numeric(5,4),

  -- Air Quality (Open-Meteo AQI)
  us_aqi integer,
  pm2_5 numeric(6,2),

  -- Satellite & Landscape Forage Context (PRD-08 — never fabricated)
  satellite_status text NOT NULL DEFAULT 'awaiting_pass' CHECK (satellite_status IN ('valid', 'cloud_masked', 'awaiting_pass', 'awaiting_cdse_credentials')),
  satellite_scene_date date,
  ndvi_core_250m numeric(5,4),
  ndvi_forage_1500m numeric(5,4),
  ndmi_canopy_moisture numeric(5,4),
  cropland_share_pct numeric(5,2),
  woodland_forage_pct numeric(5,2),

  -- Plain-language weather-modeled flight verdict
  flight_verdict text CHECK (flight_verdict IN ('optimal', 'moderate', 'restricted', 'night')),
  plain_advice text,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, hive_id, observed_hour)
);

CREATE INDEX IF NOT EXISTS idx_user_hourly_dp_user_date
  ON public.user_hourly_hive_datapoints (user_id, report_date DESC, observed_hour DESC);

CREATE INDEX IF NOT EXISTS idx_user_hourly_dp_hive_hour
  ON public.user_hourly_hive_datapoints (hive_id, observed_hour DESC);

-- Stored Daily Reports per User & Apiary
CREATE TABLE IF NOT EXISTS public.user_daily_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  apiary_id text NOT NULL,
  apiary_name text,
  report_date date NOT NULL,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL,
  hives_tracked integer NOT NULL DEFAULT 0,
  hourly_points_count integer NOT NULL DEFAULT 0,
  min_temp_c numeric(5,2),
  max_temp_c numeric(5,2),
  optimal_flight_hours numeric(4,1),
  rain_mm numeric(6,2),
  max_wind_kph numeric(6,2),
  gdd numeric(6,2),
  et0_mm numeric(6,2),
  water_balance_mm numeric(6,2),
  avg_vpd_kpa numeric(5,3),
  soil_moisture_pct numeric(5,2),
  satellite_status text DEFAULT 'awaiting_pass',
  ndvi_forage_1500m numeric(5,4),
  forage_dearth_risk text CHECK (forage_dearth_risk IN ('low', 'moderate', 'high')),
  summary_text text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, apiary_id, report_date)
);

CREATE INDEX IF NOT EXISTS idx_user_daily_reports_user_date
  ON public.user_daily_reports (user_id, report_date DESC);

-- Automatic CEBA AI Training Queue (fed from every per-user hourly data point)
CREATE TABLE IF NOT EXISTS public.ceba_training_datapoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_datapoint_id uuid REFERENCES public.user_hourly_hive_datapoints(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  hive_id text NOT NULL,
  observed_hour timestamptz NOT NULL,
  feature_payload jsonb NOT NULL,
  training_label text,
  training_status text NOT NULL DEFAULT 'queued' CHECK (training_status IN ('queued', 'exported', 'trained')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, hive_id, observed_hour)
);

CREATE INDEX IF NOT EXISTS idx_ceba_training_status
  ON public.ceba_training_datapoints (training_status, created_at DESC);

-- Trigger: Automatically enqueue every new/updated hourly hive data point for CEBA AI training
CREATE OR REPLACE FUNCTION public.enqueue_ceba_training_from_hourly()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO public.ceba_training_datapoints (
    source_datapoint_id,
    user_id,
    hive_id,
    observed_hour,
    feature_payload,
    training_label,
    training_status
  )
  VALUES (
    NEW.id,
    NEW.user_id,
    NEW.hive_id,
    NEW.observed_hour,
    jsonb_build_object(
      'gps', jsonb_build_object('lat', NEW.latitude, 'lon', NEW.longitude, 'source', NEW.coordinate_source),
      'weather', jsonb_build_object(
        'temp_c', NEW.temp_c,
        'feels_like_c', NEW.feels_like_c,
        'dewpoint_c', NEW.dewpoint_c,
        'humidity_pct', NEW.humidity_pct,
        'vpd_kpa', NEW.vpd_kpa,
        'wind_10m_kph', NEW.wind_10m_kph,
        'wind_80m_kph', NEW.wind_80m_kph,
        'wind_gust_kph', NEW.wind_gust_kph,
        'pressure_msl_hpa', NEW.pressure_msl_hpa,
        'surface_pressure_hpa', NEW.surface_pressure_hpa,
        'cloud_pct', NEW.cloud_pct,
        'precip_mm', NEW.precip_mm,
        'et0_mm', NEW.et0_mm,
        'uv_index', NEW.uv_index
      ),
      'soil', jsonb_build_object(
        'temp_0cm_c', NEW.soil_temp_0cm_c,
        'temp_6cm_c', NEW.soil_temp_6cm_c,
        'temp_18cm_c', NEW.soil_temp_18cm_c,
        'moisture_0_to_1', NEW.soil_moisture_0_to_1,
        'moisture_3_to_9', NEW.soil_moisture_3_to_9,
        'moisture_9_to_27', NEW.soil_moisture_9_to_27
      ),
      'satellite', jsonb_build_object(
        'status', NEW.satellite_status,
        'scene_date', NEW.satellite_scene_date,
        'ndvi_core_250m', NEW.ndvi_core_250m,
        'ndvi_forage_1500m', NEW.ndvi_forage_1500m,
        'ndmi_canopy_moisture', NEW.ndmi_canopy_moisture,
        'cropland_share_pct', NEW.cropland_share_pct,
        'woodland_forage_pct', NEW.woodland_forage_pct
      ),
      'aqi', jsonb_build_object('us_aqi', NEW.us_aqi, 'pm2_5', NEW.pm2_5),
      'sensors_connected', false
    ),
    COALESCE(NEW.flight_verdict, 'unknown'),
    'queued'
  )
  ON CONFLICT (user_id, hive_id, observed_hour)
  DO UPDATE SET
    source_datapoint_id = EXCLUDED.source_datapoint_id,
    feature_payload = EXCLUDED.feature_payload,
    training_label = EXCLUDED.training_label,
    training_status = 'queued';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enqueue_ceba_training_hourly ON public.user_hourly_hive_datapoints;
CREATE TRIGGER trg_enqueue_ceba_training_hourly
  AFTER INSERT OR UPDATE ON public.user_hourly_hive_datapoints
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_ceba_training_from_hourly();

-- Row Level Security (Users see only their own data; service_role/admin can audit)
ALTER TABLE public.user_hourly_hive_datapoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_daily_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_training_datapoints ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own hourly datapoints" ON public.user_hourly_hive_datapoints;
CREATE POLICY "Users read own hourly datapoints"
  ON public.user_hourly_hive_datapoints FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users upsert own hourly datapoints" ON public.user_hourly_hive_datapoints;
CREATE POLICY "Users upsert own hourly datapoints"
  ON public.user_hourly_hive_datapoints FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own daily reports" ON public.user_daily_reports;
CREATE POLICY "Users manage own daily reports"
  ON public.user_daily_reports FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users read own ceba training records" ON public.ceba_training_datapoints;
CREATE POLICY "Users read own ceba training records"
  ON public.ceba_training_datapoints FOR SELECT
  USING (auth.uid() = user_id);
