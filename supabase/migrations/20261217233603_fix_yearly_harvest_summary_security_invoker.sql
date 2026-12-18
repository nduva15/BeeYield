-- =============================================================================
-- Migration: Fix Supabase Security Advisor 0010 (security_definer_view)
-- View: public.yearly_harvest_summary
--
-- Root cause:
--   20260211110000_permanent_timothy_data_fix.sql dropped and recreated
--   public.yearly_harvest_summary without `WITH (security_invoker = true)`,
--   reverting earlier security_invoker fixes back to Postgres's default
--   SECURITY DEFINER behavior (which bypasses RLS on public.harvests).
--
-- Fix:
--   Enforce `security_invoker = true` so queries execute with the calling
--   user's privileges and respect public.harvests RLS policies, and restrict
--   SELECT grants to authenticated and service_role only.
-- =============================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.yearly_harvest_summary') IS NOT NULL THEN
    ALTER VIEW public.yearly_harvest_summary SET (security_invoker = true);
  ELSIF to_regclass('public.harvests') IS NOT NULL THEN
    CREATE VIEW public.yearly_harvest_summary
    WITH (security_invoker = true) AS
    SELECT
      user_id,
      EXTRACT(YEAR FROM harvest_date)::INTEGER AS harvest_year,
      SUM(quantity_kg) AS total_kg,
      COUNT(id) AS harvest_count
    FROM public.harvests
    GROUP BY user_id, harvest_year
    ORDER BY harvest_year DESC;
  END IF;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.yearly_harvest_summary') IS NOT NULL THEN
    REVOKE ALL ON public.yearly_harvest_summary FROM PUBLIC, anon;
    GRANT SELECT ON public.yearly_harvest_summary TO authenticated, service_role;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
