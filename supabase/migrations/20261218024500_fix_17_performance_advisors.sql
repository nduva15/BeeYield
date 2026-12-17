-- =============================================================================
-- Migration: Fix All 17 Supabase Performance Advisor Warnings
--
-- Covers:
--   1. 14 x multiple_permissive_policies (Lint 0006) across 5 tables:
--      - public.queen_rearing_batches (DELETE, INSERT, SELECT, UPDATE)
--      - public.queens                (DELETE, INSERT, SELECT, UPDATE)
--      - public.sensor_alerts         (DELETE, INSERT, SELECT, UPDATE)
--      - public.shop_memberships      (SELECT)
--      - public.shops                 (SELECT)
--   2.  3 x duplicate_index (Lint 0009) across 2 tables:
--      - public.forage_zones (idx_forage_apiary vs idx_forage_zones_apiary_id)
--      - public.forage_zones (idx_forage_user vs idx_forage_zones_user_id)
--      - public.harvests     (idx_harvests_date vs idx_harvests_harvest_date)
--
-- Safe & Idempotent: guards every DROP POLICY / DROP INDEX with verification
-- that the target table AND the kept replacement policy/index exist.
-- =============================================================================

BEGIN;

-- =============================================================================
-- SECTION 1: Fix 14 `multiple_permissive_policies` Warnings (Lint 0006)
-- =============================================================================
DO $$
BEGIN
  -- 1. public.queen_rearing_batches: drop legacy "Users manage own data" (keep qrb_owner_access)
  IF to_regclass('public.queen_rearing_batches') IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'queen_rearing_batches'
      AND policyname = 'qrb_owner_access'
  ) THEN
    DROP POLICY IF EXISTS "Users manage own data" ON public.queen_rearing_batches;
  END IF;

  -- 2. public.queens: drop legacy "Users manage own data" (keep queens_owner_access)
  IF to_regclass('public.queens') IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'queens'
      AND policyname = 'queens_owner_access'
  ) THEN
    DROP POLICY IF EXISTS "Users manage own data" ON public.queens;
  END IF;

  -- 3. public.sensor_alerts: drop legacy "Users manage own data" (keep sensor_alerts_owner_access)
  IF to_regclass('public.sensor_alerts') IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'sensor_alerts'
      AND policyname = 'sensor_alerts_owner_access'
  ) THEN
    DROP POLICY IF EXISTS "Users manage own data" ON public.sensor_alerts;
  END IF;

  -- 4. public.shop_memberships: drop duplicate SELECT policy (keep shop_memberships_self_or_admin_read)
  IF to_regclass('public.shop_memberships') IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'shop_memberships'
      AND policyname = 'shop_memberships_self_or_admin_read'
  ) THEN
    DROP POLICY IF EXISTS shop_memberships_self_or_admin_select ON public.shop_memberships;
  END IF;

  -- 5. public.shops: drop duplicate SELECT policy (keep shops_member_read)
  IF to_regclass('public.shops') IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'shops'
      AND policyname = 'shops_member_read'
  ) THEN
    DROP POLICY IF EXISTS shops_member_select ON public.shops;
  END IF;
END
$$;


-- =============================================================================
-- SECTION 2: Fix 3 `duplicate_index` Warnings (Lint 0009)
-- =============================================================================
DO $$
BEGIN
  -- 1. public.forage_zones: drop idx_forage_apiary (keep idx_forage_zones_apiary_id)
  IF to_regclass('public.forage_zones') IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'forage_zones'
      AND indexname = 'idx_forage_zones_apiary_id'
  ) THEN
    DROP INDEX IF EXISTS public.idx_forage_apiary;
  END IF;

  -- 2. public.forage_zones: drop idx_forage_user (keep idx_forage_zones_user_id)
  IF to_regclass('public.forage_zones') IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'forage_zones'
      AND indexname = 'idx_forage_zones_user_id'
  ) THEN
    DROP INDEX IF EXISTS public.idx_forage_user;
  END IF;

  -- 3. public.harvests: drop idx_harvests_date (keep idx_harvests_harvest_date)
  IF to_regclass('public.harvests') IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'harvests'
      AND indexname = 'idx_harvests_harvest_date'
  ) THEN
    DROP INDEX IF EXISTS public.idx_harvests_date;
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
