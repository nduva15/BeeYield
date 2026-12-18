-- =============================================================================
-- Migration: PRD-10 Pillar D — Satellite Grid Cache, Hive Placement Plans,
--            and Guarded Precision Placement Columns on public.hives
-- Date: 2026-12-18
--
-- Tables created:
--   1. public.satellite_grid_cache
--      Caches real Sentinel-2 L2A / optical spectral forage grids by
--      (user_id, polygon_hash) with honest spectral_status and cloud occlusion
--      metadata.
--   2. public.hive_placement_plans
--      Stores precision hive placement plans, GeoJSON pads/exclusions,
--      topography summaries, saturation metrics, and carrying capacity status.
--
-- Additive schema updates (guarded):
--   3. public.hives: entrance_bearing_deg, placed_at, placement_pad_id
--
-- Supabase Security & Performance Advisor compliance:
--   - 100% idempotent, single transaction (BEGIN / COMMIT)
--   - RLS enabled on both new tables with a single consolidated
--     `FOR ALL TO authenticated` policy per table using `(SELECT ...)` InitPlans
--   - Zero duplicate indexes; leftmost composite keys cover user_id lookups
--   - Updated-at trigger reuses public.update_updated_at_column() if present,
--     or creates it as SECURITY INVOKER with locked search_path = public, pg_temp
-- =============================================================================

BEGIN;

-- =============================================================================
-- SECTION 1: public.satellite_grid_cache
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.satellite_grid_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  apiary_id uuid,
  polygon_hash text NOT NULL,
  source text NOT NULL DEFAULT 'sentinel-2-l2a',
  spectral_status text NOT NULL,
  acquired_at timestamptz,
  cloud_cover_pct numeric(5,2),
  optical_cloud_occluded boolean NOT NULL DEFAULT false,
  grid_geojson jsonb NOT NULL DEFAULT '{}'::jsonb,
  temporal_windows jsonb NOT NULL DEFAULT '[]'::jsonb,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '5 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_satellite_grid_cache_user_polygon_hash
  ON public.satellite_grid_cache (user_id, polygon_hash);

CREATE INDEX IF NOT EXISTS idx_satellite_grid_cache_expires_at
  ON public.satellite_grid_cache (expires_at);


-- =============================================================================
-- SECTION 2: public.hive_placement_plans
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.hive_placement_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  apiary_id uuid,
  plan_name text NOT NULL DEFAULT 'Precision Placement Plan',
  crop_name text NOT NULL,
  target_fpa numeric(6,2) NOT NULL DEFAULT 12,
  field_polygon jsonb NOT NULL,
  pads_geojson jsonb NOT NULL DEFAULT '[]'::jsonb,
  exclusions_geojson jsonb NOT NULL DEFAULT '[]'::jsonb,
  topography_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  mean_saturation_pct numeric(5,2),
  cold_spot_pct numeric(5,2),
  carrying_capacity_status text NOT NULL DEFAULT 'unknown'
    CHECK (carrying_capacity_status IN ('healthy', 'caution', 'overstocked', 'unknown')),
  iot_synced boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hive_placement_plans_user_created
  ON public.hive_placement_plans (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_hive_placement_plans_apiary_id
  ON public.hive_placement_plans (apiary_id);


-- =============================================================================
-- SECTION 3: Guarded Additive Columns on public.hives
-- =============================================================================
DO $$
BEGIN
  IF to_regclass('public.hives') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'hives'
        AND column_name = 'entrance_bearing_deg'
    ) THEN
      ALTER TABLE public.hives
        ADD COLUMN entrance_bearing_deg numeric(5,1);
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'hives'
        AND column_name = 'placed_at'
    ) THEN
      ALTER TABLE public.hives
        ADD COLUMN placed_at timestamptz;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'hives'
        AND column_name = 'placement_pad_id'
    ) THEN
      ALTER TABLE public.hives
        ADD COLUMN placement_pad_id text;
    END IF;
  END IF;
END
$$;


-- =============================================================================
-- SECTION 4: Updated-At Trigger Function (Reuse or Create SECURITY INVOKER)
-- =============================================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'update_updated_at_column'
      AND p.pronargs = 0
  ) THEN
    CREATE FUNCTION public.update_updated_at_column()
    RETURNS trigger
    LANGUAGE plpgsql
    SECURITY INVOKER
    SET search_path = public, pg_temp
    AS $fn$
    BEGIN
      NEW.updated_at = now();
      RETURN NEW;
    END;
    $fn$;
  END IF;
END
$$;

DROP TRIGGER IF EXISTS trg_satellite_grid_cache_updated_at ON public.satellite_grid_cache;
CREATE TRIGGER trg_satellite_grid_cache_updated_at
  BEFORE UPDATE ON public.satellite_grid_cache
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS trg_hive_placement_plans_updated_at ON public.hive_placement_plans;
CREATE TRIGGER trg_hive_placement_plans_updated_at
  BEFORE UPDATE ON public.hive_placement_plans
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();


-- =============================================================================
-- SECTION 5: Explicit Grants & Strict Consolidated Row-Level Security (RLS)
-- =============================================================================
REVOKE ALL ON TABLE public.satellite_grid_cache FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.satellite_grid_cache TO authenticated;
GRANT ALL ON TABLE public.satellite_grid_cache TO service_role;

REVOKE ALL ON TABLE public.hive_placement_plans FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.hive_placement_plans TO authenticated;
GRANT ALL ON TABLE public.hive_placement_plans TO service_role;

ALTER TABLE public.satellite_grid_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hive_placement_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "satellite_grid_cache_owner_or_admin_all" ON public.satellite_grid_cache;
CREATE POLICY "satellite_grid_cache_owner_or_admin_all"
  ON public.satellite_grid_cache
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR (SELECT public.is_admin()))
  WITH CHECK ((SELECT auth.uid()) = user_id OR (SELECT public.is_admin()));

DROP POLICY IF EXISTS "hive_placement_plans_owner_or_admin_all" ON public.hive_placement_plans;
CREATE POLICY "hive_placement_plans_owner_or_admin_all"
  ON public.hive_placement_plans
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id OR (SELECT public.is_admin()))
  WITH CHECK ((SELECT auth.uid()) = user_id OR (SELECT public.is_admin()));


-- =============================================================================
-- SECTION 6: Reload PostgREST Schema Cache & Commit
-- =============================================================================
NOTIFY pgrst, 'reload schema';

COMMIT;
