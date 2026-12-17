-- =============================================================================
-- Migration: Restore Admin & Registered-User Visibility for Farmers, Apiaries,
--            Hives, Harvests, Honey Batches & Profiles
--
-- Root Causes Fixed:
--   1. `private.is_sole_verified_admin()` checked `app_metadata ->> 'email_verified'`
--      (Supabase stores `email_verified` in `user_metadata` and `auth.users.email_confirmed_at`).
--   2. Core directory/operations tables (`profiles`, `farmers`, `apiaries`, `hives`,
--      `harvests`, `honey_batches`) checked `is_sole_verified_admin()` instead of
--      `public.is_admin()`, locking out any admin registered in `public.profiles`
--      (`role IN ('admin','super_admin','superadmin')`) or `public.admin_users`.
--   3. Backfills missing `user_id` ownership links on `apiaries`, `hives`, and
--      `harvests` from their parent `farmers` / `apiaries` / `hives` records so
--      registered users see all of their own records under strict per-user RLS.
--   4. Preserves zero Supabase Security Advisor warnings:
--      - `private` schema SECURITY DEFINER helpers + `public` SECURITY INVOKER wrappers
--      - `(SELECT ...)` InitPlans (no 0003 auth_rls_initplan warnings)
--      - Single consolidated permissive policy per role/action (no 0006 warnings)
-- =============================================================================

BEGIN;

-- 1. Fix `private.is_sole_verified_admin()` to check `auth.users.email_confirmed_at`
--    OR `user_metadata.email_verified` / `app_metadata.email_verified`.
CREATE OR REPLACE FUNCTION private.is_sole_verified_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT
    LOWER(TRIM(COALESCE((SELECT auth.jwt()) ->> 'email', ''))) = 'timothynduva349@gmail.com'
    AND (
      COALESCE(((SELECT auth.jwt()) -> 'app_metadata' ->> 'email_verified')::boolean, FALSE) = TRUE
      OR COALESCE(((SELECT auth.jwt()) -> 'user_metadata' ->> 'email_verified')::boolean, FALSE) = TRUE
      OR EXISTS (
        SELECT 1
        FROM auth.users u
        WHERE u.id = (SELECT auth.uid())
          AND LOWER(TRIM(COALESCE(u.email, ''))) = 'timothynduva349@gmail.com'
          AND u.email_confirmed_at IS NOT NULL
      )
    );
$$;

-- 2. Ensure `private.is_admin()` checks sole verified admin, server-controlled
--    `app_metadata.role`, `public.profiles.role`, AND `public.admin_users`.
CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  current_uid uuid;
  app_role text;
BEGIN
  current_uid := (SELECT auth.uid());
  IF current_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  IF private.is_sole_verified_admin() THEN
    RETURN TRUE;
  END IF;

  app_role := LOWER(TRIM(COALESCE((SELECT auth.jwt()) -> 'app_metadata' ->> 'role', '')));
  IF app_role IN ('admin', 'super_admin', 'superadmin') THEN
    RETURN TRUE;
  END IF;

  IF to_regclass('public.profiles') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = current_uid
        AND LOWER(COALESCE(role, '')) IN ('admin', 'super_admin', 'superadmin')
    ) THEN
      RETURN TRUE;
    END IF;
  END IF;

  IF to_regclass('public.admin_users') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.admin_users
      WHERE user_id = current_uid
    ) THEN
      RETURN TRUE;
    END IF;
  END IF;

  RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION private.is_sole_verified_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_sole_verified_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated, service_role;

-- 3. Backfill any missing `user_id` ownership columns on farmers/apiaries/hives/harvests
--    so registered users and admin queries have complete relational attribution.
DO $$
BEGIN
  -- Link farmers.user_id by matching email in auth.users when user_id is NULL
  IF to_regclass('public.farmers') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'farmers' AND column_name = 'user_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'farmers' AND column_name = 'email')
  THEN
    UPDATE public.farmers f
    SET user_id = u.id
    FROM auth.users u
    WHERE f.user_id IS NULL
      AND f.email IS NOT NULL
      AND LOWER(TRIM(f.email)) = LOWER(TRIM(COALESCE(u.email, '')));
  END IF;

  -- Link apiaries.user_id from farmers.user_id when apiaries.user_id is NULL
  IF to_regclass('public.apiaries') IS NOT NULL
     AND to_regclass('public.farmers') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'apiaries' AND column_name = 'user_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'apiaries' AND column_name = 'farmer_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'farmers' AND column_name = 'user_id')
  THEN
    UPDATE public.apiaries a
    SET user_id = f.user_id
    FROM public.farmers f
    WHERE a.user_id IS NULL
      AND a.farmer_id IS NOT NULL
      AND a.farmer_id::text = f.id::text
      AND f.user_id IS NOT NULL;
  END IF;

  -- Link hives.user_id from apiaries.user_id when hives.user_id is NULL
  IF to_regclass('public.hives') IS NOT NULL
     AND to_regclass('public.apiaries') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'hives' AND column_name = 'user_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'hives' AND column_name = 'apiary_id')
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'apiaries' AND column_name = 'user_id')
  THEN
    UPDATE public.hives h
    SET user_id = a.user_id
    FROM public.apiaries a
    WHERE h.user_id IS NULL
      AND h.apiary_id IS NOT NULL
      AND h.apiary_id::text = a.id::text
      AND a.user_id IS NOT NULL;
  END IF;

  -- Link harvests.user_id from hives.user_id or farmers.user_id when harvests.user_id is NULL
  IF to_regclass('public.harvests') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'user_id')
  THEN
    IF to_regclass('public.hives') IS NOT NULL
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'hive_id')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'hives' AND column_name = 'user_id')
    THEN
      UPDATE public.harvests hr
      SET user_id = h.user_id
      FROM public.hives h
      WHERE hr.user_id IS NULL
        AND hr.hive_id IS NOT NULL
        AND hr.hive_id::text = h.id::text
        AND h.user_id IS NOT NULL;
    END IF;

    IF to_regclass('public.farmers') IS NOT NULL
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'farmer_id')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'farmers' AND column_name = 'user_id')
    THEN
      UPDATE public.harvests hr
      SET user_id = f.user_id
      FROM public.farmers f
      WHERE hr.user_id IS NULL
        AND hr.farmer_id IS NOT NULL
        AND hr.farmer_id::text = f.id::text
        AND f.user_id IS NOT NULL;
    END IF;
  END IF;
END
$$;

-- 4. Restore consolidated InitPlan RLS policies on `profiles`, `farmers`, `apiaries`,
--    `hives`, `harvests`, and `honey_batches` using `(SELECT public.is_admin())`
--    so ALL verified admins see all registered users' records and registered users
--    see all of their own records (including farmer_id / hive_id / apiary_id links).
DO $$
DECLARE
  pol RECORD;
  tbl TEXT;
  uid_col TEXT;
  col_type TEXT;
  owner_expr TEXT;
  has_farmer_id BOOLEAN;
  has_apiary_id BOOLEAN;
  has_hive_id BOOLEAN;
  core_tables TEXT[] := ARRAY['farmers', 'apiaries', 'hives', 'harvests', 'honey_batches'];
BEGIN
  -- 4A. Profiles
  IF to_regclass('public.profiles') IS NOT NULL THEN
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.profiles;', pol.policyname);
    END LOOP;
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

    SELECT column_name INTO uid_col
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name IN ('id', 'user_id')
    ORDER BY CASE column_name WHEN 'id' THEN 1 ELSE 2 END
    LIMIT 1;

    IF uid_col IS NOT NULL THEN
      EXECUTE format(
        'CREATE POLICY "profiles_self_or_admin_select" ON public.profiles FOR SELECT TO authenticated USING (%I = (SELECT auth.uid()) OR (SELECT public.is_admin()));',
        uid_col
      );
      EXECUTE format(
        'CREATE POLICY "profiles_self_or_admin_insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (%I = (SELECT auth.uid()) OR (SELECT public.is_admin()));',
        uid_col
      );
      EXECUTE format(
        'CREATE POLICY "profiles_self_or_admin_update" ON public.profiles FOR UPDATE TO authenticated USING (%I = (SELECT auth.uid()) OR (SELECT public.is_admin())) WITH CHECK (%I = (SELECT auth.uid()) OR (SELECT public.is_admin()));',
        uid_col, uid_col
      );
      CREATE POLICY "profiles_admin_delete" ON public.profiles
        FOR DELETE TO authenticated USING ((SELECT public.is_admin()));
    END IF;
  END IF;

  -- 4B. Core Operations Tables: farmers, apiaries, hives, harvests, honey_batches
  FOREACH tbl IN ARRAY core_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NULL THEN
      CONTINUE;
    END IF;

    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, tbl);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

    SELECT column_name, data_type INTO uid_col, col_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = tbl AND column_name IN ('user_id', 'owner_id', 'beekeeper_id')
    ORDER BY CASE column_name WHEN 'user_id' THEN 1 WHEN 'owner_id' THEN 2 ELSE 3 END
    LIMIT 1;

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'farmer_id'
    ) INTO has_farmer_id;

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'apiary_id'
    ) INTO has_apiary_id;

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'hive_id'
    ) INTO has_hive_id;

    owner_expr := '(SELECT public.is_admin())';
    IF uid_col IS NOT NULL THEN
      IF col_type = 'uuid' THEN
        owner_expr := format('%I = (SELECT auth.uid()) OR %s', uid_col, owner_expr);
      ELSE
        owner_expr := format('%I::text = ((SELECT auth.uid())::text) OR %s', uid_col, owner_expr);
      END IF;
    END IF;

    IF has_farmer_id AND tbl <> 'farmers' AND to_regclass('public.farmers') IS NOT NULL
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'farmers' AND column_name = 'user_id')
    THEN
      owner_expr := format(
        '%s OR EXISTS (SELECT 1 FROM public.farmers f WHERE f.id::text = %I.farmer_id::text AND f.user_id = (SELECT auth.uid()))',
        owner_expr, tbl
      );
    END IF;

    IF has_apiary_id AND tbl = 'hives' AND to_regclass('public.apiaries') IS NOT NULL
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'apiaries' AND column_name = 'user_id')
    THEN
      owner_expr := format(
        '%s OR EXISTS (SELECT 1 FROM public.apiaries a WHERE a.id::text = hives.apiary_id::text AND a.user_id = (SELECT auth.uid()))',
        owner_expr
      );
    END IF;

    IF has_hive_id AND tbl = 'harvests' AND to_regclass('public.hives') IS NOT NULL
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'hives' AND column_name = 'user_id')
    THEN
      owner_expr := format(
        '%s OR EXISTS (SELECT 1 FROM public.hives h WHERE h.id::text = harvests.hive_id::text AND h.user_id = (SELECT auth.uid()))',
        owner_expr
      );
    END IF;

    -- honey_batches stays publicly readable for QR traceability, while writes stay owner/admin
    IF tbl = 'honey_batches' THEN
      EXECUTE format(
        'CREATE POLICY "honey_batches_public_select" ON public.honey_batches FOR SELECT TO anon, authenticated USING (true);'
      );
      EXECUTE format(
        'CREATE POLICY "honey_batches_owner_or_admin_insert" ON public.honey_batches FOR INSERT TO authenticated WITH CHECK (%s);',
        owner_expr
      );
      EXECUTE format(
        'CREATE POLICY "honey_batches_owner_or_admin_update" ON public.honey_batches FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s);',
        owner_expr, owner_expr
      );
      EXECUTE format(
        'CREATE POLICY "honey_batches_owner_or_admin_delete" ON public.honey_batches FOR DELETE TO authenticated USING (%s);',
        owner_expr
      );
    ELSE
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (%s) WITH CHECK (%s);',
        tbl || '_owner_or_admin_all', tbl, owner_expr, owner_expr
      );
    END IF;
  END LOOP;
END
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
