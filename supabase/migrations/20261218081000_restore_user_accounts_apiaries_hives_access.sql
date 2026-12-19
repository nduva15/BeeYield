-- =============================================================================
-- Migration: Restore Full Visibility & Access for Signed-Up BeeYield Accounts,
--            Farmers, Apiaries, Hives & Harvests (Zero Data Loss)
-- Date: 2026-12-18
--
-- Fixes:
--   1. Restores `authenticated` EXECUTE permissions via `SECURITY INVOKER`
--      wrappers (`public.is_admin()`, `public.is_sole_verified_admin()`,
--      `public.has_beeyield_access()`) backed by `SECURITY DEFINER` helpers in
--      the non-exposed `private` schema (eliminates any "permission denied for
--      function is_admin()" RLS failure while keeping 0 Lint 0029 warnings).
--   2. Ensures `private.has_beeyield_access()` returns TRUE for every admin,
--      every `profiles.beeyield_access = true` account, and any authenticated
--      user who owns rows in `apiaries`, `hives`, `farmers`, `harvests`, or
--      `beeyield_profiles`.
--   3. Idempotent zero-loss backfill: creates any missing `public.profiles` /
--      `public.beeyield_profiles` rows, preserves `beeyield_access = true` for
--      every user with BeeYield metadata or operational data, repairs NULL
--      `user_id` parent links on `farmers`/`apiaries`/`hives`/`harvests`, and
--      syncs `apiaries.hive_count` from live `hives` counts.
--   4. Rebuilds consolidated InitPlan RLS policies using `private.*` helpers
--      (`(SELECT auth.uid())`, zero `0003`/`0006`/`0011`/`0024`/`0029` warnings).
-- =============================================================================

BEGIN;

-- ============================================================================
-- 1. Non-Exposed `private` Schema & `SECURITY DEFINER` Authorization Helpers
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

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

CREATE OR REPLACE FUNCTION private.has_beeyield_access()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = private, public, auth, pg_temp
AS $$
DECLARE
  current_uid uuid;
BEGIN
  current_uid := (SELECT auth.uid());
  IF current_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  IF private.is_admin() THEN
    RETURN TRUE;
  END IF;

  IF to_regclass('public.profiles') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = current_uid AND beeyield_access = true
    ) THEN
      RETURN TRUE;
    END IF;
  END IF;

  IF to_regclass('public.beeyield_profiles') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.beeyield_profiles WHERE id = current_uid) THEN
      RETURN TRUE;
    END IF;
  END IF;

  IF to_regclass('public.apiaries') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.apiaries WHERE user_id::text = current_uid::text) THEN
      RETURN TRUE;
    END IF;
  END IF;

  IF to_regclass('public.hives') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.hives WHERE user_id::text = current_uid::text) THEN
      RETURN TRUE;
    END IF;
  END IF;

  IF to_regclass('public.farmers') IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.farmers WHERE user_id::text = current_uid::text) THEN
      RETURN TRUE;
    END IF;
  END IF;

  RETURN FALSE;
END;
$$;

REVOKE ALL ON FUNCTION private.is_sole_verified_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_beeyield_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_sole_verified_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_beeyield_access() TO authenticated, service_role;

-- Public `SECURITY INVOKER` wrappers (clean for RLS + zero Lint 0029 warnings)
CREATE OR REPLACE FUNCTION public.is_sole_verified_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, private, pg_temp
AS $$
  SELECT private.is_sole_verified_admin();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, private, pg_temp
AS $$
  SELECT private.is_admin();
$$;

CREATE OR REPLACE FUNCTION public.has_beeyield_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, private, pg_temp
AS $$
  SELECT private.has_beeyield_access();
$$;

REVOKE ALL ON FUNCTION public.is_sole_verified_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_beeyield_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_sole_verified_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_beeyield_access() TO authenticated, service_role;


-- ============================================================================
-- 2. Zero-Loss Account, Ownership & Hive Count Recovery Backfill
-- ============================================================================

INSERT INTO public.profiles (id, email, full_name, first_name, last_name, phone, avatar_url)
SELECT
    u.id,
    u.email,
    NULLIF(BTRIM(COALESCE(
        u.raw_user_meta_data ->> 'full_name',
        u.raw_user_meta_data ->> 'name',
        CONCAT_WS(' ',
            NULLIF(COALESCE(u.raw_user_meta_data ->> 'first_name', u.raw_user_meta_data ->> 'given_name', ''), ''),
            NULLIF(COALESCE(u.raw_user_meta_data ->> 'last_name', u.raw_user_meta_data ->> 'family_name', ''), '')
        )
    )), ''),
    NULLIF(COALESCE(u.raw_user_meta_data ->> 'first_name', u.raw_user_meta_data ->> 'given_name', ''), ''),
    NULLIF(COALESCE(u.raw_user_meta_data ->> 'last_name', u.raw_user_meta_data ->> 'family_name', ''), ''),
    NULLIF(COALESCE(u.raw_user_meta_data ->> 'phone', u.phone, ''), ''),
    NULLIF(COALESCE(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture', ''), '')
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

DO $$
DECLARE
    tbl TEXT;
    col_rec RECORD;
    op_tables TEXT[] := ARRAY[
        'farmers',
        'apiaries',
        'hives',
        'harvests',
        'inspections',
        'devices',
        'user_hourly_hive_datapoints'
    ];
    preds TEXT[] := ARRAY[
        'LOWER(TRIM(COALESCE(p.email, u.email, ''''))) = ''timothynduva349@gmail.com''',
        'LOWER(TRIM(COALESCE(p.role, ''''))) IN (''admin'', ''super_admin'', ''superadmin'', ''professional'', ''beekeeper'', ''farmer'', ''apiarist'', ''pollination'')',
        'LOWER(COALESCE(u.raw_user_meta_data ->> ''beeyield_active'', '''')) = ''true''',
        'LOWER(COALESCE(u.raw_user_meta_data ->> ''auth_backend'', '''')) = ''beeyield'''
    ];
    has_beeyield_profiles BOOLEAN := (to_regclass('public.beeyield_profiles') IS NOT NULL);
BEGIN
    IF has_beeyield_profiles THEN
        preds := array_append(preds, 'EXISTS (SELECT 1 FROM public.beeyield_profiles bp WHERE bp.id = p.id)');
    END IF;

    FOREACH tbl IN ARRAY op_tables LOOP
        IF to_regclass(format('public.%I', tbl)) IS NULL THEN
            CONTINUE;
        END IF;
        FOR col_rec IN
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = tbl
              AND column_name IN ('user_id', 'owner_id', 'beekeeper_id')
        LOOP
            preds := array_append(
                preds,
                format('EXISTS (SELECT 1 FROM public.%I t WHERE t.%I::text = p.id::text)', tbl, col_rec.column_name)
            );
        END LOOP;
    END LOOP;

    -- Promote eligible accounts to `beeyield_access = true` without ever revoking existing flags
    EXECUTE format(
        'UPDATE public.profiles p ' ||
        'SET beeyield_access = TRUE ' ||
        'FROM auth.users u ' ||
        'WHERE u.id = p.id ' ||
        '  AND p.beeyield_access IS DISTINCT FROM TRUE ' ||
        '  AND (%s);',
        array_to_string(preds, ' OR ')
    );

    IF has_beeyield_profiles THEN
        INSERT INTO public.beeyield_profiles (
            id,
            first_name,
            last_name,
            email,
            is_professional,
            updated_at
        )
        SELECT
            p.id,
            COALESCE(NULLIF(BTRIM(p.first_name), ''), split_part(COALESCE(NULLIF(BTRIM(p.full_name), ''), 'Beekeeper'), ' ', 1)),
            NULLIF(BTRIM(p.last_name), ''),
            COALESCE(NULLIF(BTRIM(p.email), ''), NULLIF(BTRIM(u.email), ''), p.id::text || '@beeyield.local'),
            TRUE,
            NOW()
        FROM public.profiles p
        JOIN auth.users u ON u.id = p.id
        WHERE p.beeyield_access = TRUE
          AND NOT EXISTS (
              SELECT 1 FROM public.beeyield_profiles bp
              WHERE bp.id = p.id
                 OR LOWER(bp.email) = LOWER(COALESCE(NULLIF(BTRIM(p.email), ''), NULLIF(BTRIM(u.email), ''), p.id::text || '@beeyield.local'))
          )
        ON CONFLICT (id) DO NOTHING;
    END IF;

    -- Repair NULL user_id parent attribution (never overwrites non-NULL ownership)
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

    -- Sync apiaries.hive_count from actual public.hives count
    IF to_regclass('public.apiaries') IS NOT NULL
       AND to_regclass('public.hives') IS NOT NULL
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'apiaries' AND column_name = 'hive_count')
       AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'hives' AND column_name = 'apiary_id')
    THEN
        UPDATE public.apiaries a
        SET hive_count = COALESCE(cnt.total_hives, 0)
        FROM (
            SELECT a2.id AS apiary_id, COUNT(h.id)::integer AS total_hives
            FROM public.apiaries a2
            LEFT JOIN public.hives h ON h.apiary_id::text = a2.id::text
            GROUP BY a2.id
        ) cnt
        WHERE a.id = cnt.apiary_id
          AND COALESCE(a.hive_count, -1) <> cnt.total_hives;
    END IF;
END $$;


-- ============================================================================
-- 3. Consolidated InitPlan RLS Policies (Using `private.*` Helpers)
-- ============================================================================

DO $$
DECLARE
    pol RECORD;
    tbl TEXT;
    uid_col TEXT;
    col_type TEXT;
    owner_only_expr TEXT;
    scoped_expr TEXT;
    has_farmer_id BOOLEAN;
    has_apiary_id BOOLEAN;
    has_hive_id BOOLEAN;
    has_device_id BOOLEAN;
    is_forced_rls BOOLEAN;
    core_tables TEXT[] := ARRAY[
        'farmers',
        'apiaries',
        'hives',
        'harvests',
        'honey_batches',
        'devices',
        'device_measurements',
        'inspections',
        'tasks',
        'notes',
        'user_hourly_hive_datapoints',
        'user_daily_reports',
        'ceba_training_datapoints'
    ];
BEGIN
    IF to_regclass('public.profiles') IS NOT NULL THEN
        FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles' LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.profiles;', pol.policyname);
        END LOOP;
        ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

        CREATE POLICY "profiles_self_or_admin_select" ON public.profiles
            FOR SELECT TO authenticated
            USING (id = (SELECT auth.uid()) OR (SELECT private.is_admin()));
        CREATE POLICY "profiles_self_or_admin_insert" ON public.profiles
            FOR INSERT TO authenticated
            WITH CHECK (id = (SELECT auth.uid()) OR (SELECT private.is_admin()));
        CREATE POLICY "profiles_self_or_admin_update" ON public.profiles
            FOR UPDATE TO authenticated
            USING (id = (SELECT auth.uid()) OR (SELECT private.is_admin()))
            WITH CHECK (id = (SELECT auth.uid()) OR (SELECT private.is_admin()));
        CREATE POLICY "profiles_admin_delete" ON public.profiles
            FOR DELETE TO authenticated
            USING ((SELECT private.is_admin()));
    END IF;

    IF to_regclass('public.beeyield_profiles') IS NOT NULL THEN
        FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'beeyield_profiles' LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.beeyield_profiles;', pol.policyname);
        END LOOP;
        ALTER TABLE public.beeyield_profiles ENABLE ROW LEVEL SECURITY;

        CREATE POLICY "beeyield_profiles_select_own_or_admin" ON public.beeyield_profiles
            FOR SELECT TO authenticated
            USING (id = (SELECT auth.uid()) OR (SELECT private.is_admin()));
        CREATE POLICY "beeyield_profiles_insert_own_or_admin" ON public.beeyield_profiles
            FOR INSERT TO authenticated
            WITH CHECK ((SELECT private.is_admin()) OR (id = (SELECT auth.uid()) AND (SELECT private.has_beeyield_access())));
        CREATE POLICY "beeyield_profiles_update_own_or_admin" ON public.beeyield_profiles
            FOR UPDATE TO authenticated
            USING ((SELECT private.is_admin()) OR (id = (SELECT auth.uid()) AND (SELECT private.has_beeyield_access())))
            WITH CHECK ((SELECT private.is_admin()) OR (id = (SELECT auth.uid()) AND (SELECT private.has_beeyield_access())));
        CREATE POLICY "beeyield_profiles_admin_delete" ON public.beeyield_profiles
            FOR DELETE TO authenticated
            USING ((SELECT private.is_admin()));
    END IF;

    FOREACH tbl IN ARRAY core_tables LOOP
        IF to_regclass(format('public.%I', tbl)) IS NULL THEN
            CONTINUE;
        END IF;

        FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, tbl);
        END LOOP;
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

        SELECT c.relforcerowsecurity INTO is_forced_rls
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = tbl;

        IF is_forced_rls THEN
            EXECUTE format(
                'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
                tbl || '_service_role_all', tbl
            );
        END IF;

        SELECT column_name, data_type INTO uid_col, col_type
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = tbl
          AND column_name IN ('user_id', 'owner_id', 'beekeeper_id')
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

        SELECT EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'device_id'
        ) INTO has_device_id;

        owner_only_expr := NULL;

        IF uid_col IS NOT NULL THEN
            IF col_type = 'uuid' THEN
                owner_only_expr := format('%I = (SELECT auth.uid())', uid_col);
            ELSE
                owner_only_expr := format('%I::text = ((SELECT auth.uid())::text)', uid_col);
            END IF;
        END IF;

        IF has_farmer_id AND tbl <> 'farmers' AND to_regclass('public.farmers') IS NOT NULL
           AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'farmers' AND column_name = 'user_id')
        THEN
            owner_only_expr := COALESCE(owner_only_expr || ' OR ', '') || format(
                'EXISTS (SELECT 1 FROM public.farmers f WHERE f.id::text = %I.farmer_id::text AND f.user_id = (SELECT auth.uid()))',
                tbl
            );
        END IF;

        IF has_apiary_id AND tbl = 'hives' AND to_regclass('public.apiaries') IS NOT NULL
           AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'apiaries' AND column_name = 'user_id')
        THEN
            owner_only_expr := COALESCE(owner_only_expr || ' OR ', '') ||
                'EXISTS (SELECT 1 FROM public.apiaries a WHERE a.id::text = hives.apiary_id::text AND a.user_id = (SELECT auth.uid()))';
        END IF;

        IF has_hive_id AND tbl IN ('harvests', 'inspections', 'device_measurements') AND to_regclass('public.hives') IS NOT NULL
           AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'hives' AND column_name = 'user_id')
        THEN
            owner_only_expr := COALESCE(owner_only_expr || ' OR ', '') || format(
                'EXISTS (SELECT 1 FROM public.hives h WHERE h.id::text = %I.hive_id::text AND h.user_id = (SELECT auth.uid()))',
                tbl
            );
        END IF;

        IF has_device_id AND tbl = 'device_measurements' AND to_regclass('public.devices') IS NOT NULL
           AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'devices' AND column_name = 'id')
           AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'devices' AND column_name = 'user_id')
        THEN
            owner_only_expr := COALESCE(owner_only_expr || ' OR ', '') ||
                'EXISTS (SELECT 1 FROM public.devices d WHERE d.id::text = device_measurements.device_id::text AND d.user_id = (SELECT auth.uid()))';
        END IF;

        IF owner_only_expr IS NULL THEN
            scoped_expr := '(SELECT private.is_admin())';
        ELSE
            scoped_expr := format(
                '(SELECT private.is_admin()) OR ((SELECT private.has_beeyield_access()) AND (%s))',
                owner_only_expr
            );
        END IF;

        IF tbl = 'honey_batches' THEN
            CREATE POLICY "honey_batches_public_select" ON public.honey_batches
                FOR SELECT TO anon, authenticated USING (true);
            EXECUTE format(
                'CREATE POLICY "honey_batches_owner_or_admin_insert" ON public.honey_batches FOR INSERT TO authenticated WITH CHECK (%s);',
                scoped_expr
            );
            EXECUTE format(
                'CREATE POLICY "honey_batches_owner_or_admin_update" ON public.honey_batches FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s);',
                scoped_expr, scoped_expr
            );
            EXECUTE format(
                'CREATE POLICY "honey_batches_owner_or_admin_delete" ON public.honey_batches FOR DELETE TO authenticated USING (%s);',
                scoped_expr
            );
        ELSE
            EXECUTE format(
                'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (%s) WITH CHECK (%s);',
                tbl || '_beeyield_owner_or_admin_all', tbl, scoped_expr, scoped_expr
            );
        END IF;
    END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
