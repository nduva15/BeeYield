-- =============================================================================
-- Migration: CEBA AI Hourly Training Runs & Daily Manifests (Vercel Cron)
-- Date: 2026-12-20
--
-- Tables created:
--   1. public.ceba_training_runs    - Hourly training run summaries & concise updates
--   2. public.ceba_daily_manifests  - Daily SHA-256 training manifests & digests
--
-- Security & Privacy Guarantees:
--   - All stored JSON payloads are strictly PII-free aggregate metadata only
--     (zero emails, names, phone numbers, GPS coordinates, or user messages).
--   - ENABLE + FORCE ROW LEVEL SECURITY on both tables.
--   - SELECT restricted strictly to `service_role` and `public.is_sole_admin()`.
--   - Zero `anon` access and zero broad `USING (true)` policies for `authenticated`.
-- =============================================================================

BEGIN;

-- ============================================================================
-- 1. Sole-Admin Helper Function (`public.is_sole_admin()`)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.is_sole_admin()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF to_regprocedure('private.is_sole_verified_admin()') IS NOT NULL THEN
    RETURN private.is_sole_verified_admin();
  END IF;

  RETURN (
    LOWER(TRIM(COALESCE((SELECT auth.jwt()) ->> 'email', ''))) = 'timothynduva349@gmail.com'
    AND (
      COALESCE(((SELECT auth.jwt()) -> 'app_metadata' ->> 'email_verified')::boolean, FALSE) = TRUE
      OR COALESCE(((SELECT auth.jwt()) -> 'user_metadata' ->> 'email_verified')::boolean, FALSE) = TRUE
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_sole_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_sole_admin() TO authenticated, service_role;

-- ============================================================================
-- 2. public.ceba_training_runs (Hourly Run Aggregate Ledger)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_training_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id text NOT NULL UNIQUE,
  run_hour timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('completed', 'completed_local_fallback')),
  records_trained integer NOT NULL DEFAULT 0 CHECK (records_trained >= 0),
  datasets_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  hourly_update_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_training_runs_hour
  ON public.ceba_training_runs (run_hour DESC, created_at DESC);

-- ============================================================================
-- 3. public.ceba_daily_manifests (Daily SHA-256 Training Manifests)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_daily_manifests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  manifest_date date NOT NULL UNIQUE,
  manifest_sha256 text NOT NULL,
  hourly_runs_count integer NOT NULL DEFAULT 0 CHECK (hourly_runs_count >= 0),
  manifest_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  daily_update_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_daily_manifests_date
  ON public.ceba_daily_manifests (manifest_date DESC);

-- ============================================================================
-- 4. Strict Row-Level Security & Least-Privilege Grants
-- ============================================================================
ALTER TABLE public.ceba_training_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_training_runs FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_training_runs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ceba_training_runs TO authenticated;
GRANT ALL ON public.ceba_training_runs TO service_role;

DROP POLICY IF EXISTS "ceba_training_runs_sole_admin_select" ON public.ceba_training_runs;
CREATE POLICY "ceba_training_runs_sole_admin_select"
  ON public.ceba_training_runs
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_sole_admin()));

DROP POLICY IF EXISTS "ceba_training_runs_service_role_all" ON public.ceba_training_runs;
CREATE POLICY "ceba_training_runs_service_role_all"
  ON public.ceba_training_runs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

ALTER TABLE public.ceba_daily_manifests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_daily_manifests FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_daily_manifests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ceba_daily_manifests TO authenticated;
GRANT ALL ON public.ceba_daily_manifests TO service_role;

DROP POLICY IF EXISTS "ceba_daily_manifests_sole_admin_select" ON public.ceba_daily_manifests;
CREATE POLICY "ceba_daily_manifests_sole_admin_select"
  ON public.ceba_daily_manifests
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_sole_admin()));

DROP POLICY IF EXISTS "ceba_daily_manifests_service_role_all" ON public.ceba_daily_manifests;
CREATE POLICY "ceba_daily_manifests_service_role_all"
  ON public.ceba_daily_manifests
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

NOTIFY pgrst, 'reload schema';

COMMIT;
