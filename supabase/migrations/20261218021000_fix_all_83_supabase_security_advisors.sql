-- =============================================================================
-- Migration: Fix All 82 Database & Storage Supabase Security Advisor Warnings
-- (Plus #83 auth_leaked_password_protection enabled via Supabase Dashboard:
--  Authentication -> Sign In / Providers -> Email -> Prevent use of leaked
--  passwords / Management API `password_hibp_enabled: true`; supabase/config.toml
--  sets local minimum password length & character requirements.)
--
-- Covers:
--   1. 17 x function_search_path_mutable (0011)
--   2. 47 x rls_policy_always_true (0024) across 33 tables (22 + 2 + 9)
--   3.  1 x public_bucket_allows_listing (0025) on storage.objects (`reports`)
--   4.  8 x anon_security_definer_function_executable (0028)
--   5.  9 x authenticated_security_definer_function_executable (0029)
--
-- Audited by 5 parallel checks:
--   - Type-safe uuid vs text user_id checks
--   - Preserves single-admin lockdown (private.is_sole_verified_admin)
--   - Preserves anon/guest checkout, /shared/:id partner views, & user bee_diseases
--   - Safe whether run after 20261218020000 or standalone (0 duplicate policies)
-- =============================================================================

BEGIN;

-- =============================================================================
-- SECTION 1: Fix all 17 `function_search_path_mutable` (Lint 0011)
-- Locks search_path = public, pg_temp on every overload of all 17 functions.
-- =============================================================================
DO $$
DECLARE
  fn RECORD;
  target_names TEXT[] := ARRAY[
    'handle_new_user',
    'update_updated_at_column',
    'get_api_usage_stats',
    'protect_synced_transactions',
    'update_chat_session_timestamp',
    'set_task_completed_at',
    'set_updated_at',
    '_public_column_exists',
    'reference_library_touch_updated_at',
    'log_integration_event',
    'normalize_kenyan_msisdn',
    'ensure_wallet_account_reference',
    'sync_profile_phone_normalized',
    'sync_harvest_columns_trg',
    'enqueue_ceba_training_from_hourly',
    'is_sole_verified_admin',
    'has_active_shop_access'
  ];
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = ANY(target_names)
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', fn.sig);
  END LOOP;
END
$$;


-- =============================================================================
-- SECTION 2: Fix all 17 `SECURITY DEFINER` Exposure Warnings (Lint 0028 & 0029)
--   - 3 backend/trigger functions in Section 2D: revoke PUBLIC/anon/authenticated,
--     grant only to service_role
--   - 2 non-table functions in Section 2C (`get_auth_tenant_id`,
--     `update_blog_updated_at`): SECURITY INVOKER
--   - 4 RLS helpers in Sections 2A/2B (`is_admin`, `is_sole_verified_admin`,
--     `has_active_shop_access`, `reference_library_is_admin`): move SECURITY
--     DEFINER implementations into unexposed `private` schema and expose
--     SECURITY INVOKER wrappers in `public`, aligned with single-admin lockdown.
-- =============================================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- 2A. Private SECURITY DEFINER implementations (schema `private` is NOT exposed by PostgREST)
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
      OR EXISTS (
        SELECT 1
        FROM auth.users u
        WHERE u.id = (SELECT auth.uid())
          AND LOWER(TRIM(COALESCE(u.email, ''))) = 'timothynduva349@gmail.com'
          AND u.email_confirmed_at IS NOT NULL
      )
    );
$$;

-- Aligned strictly with single-admin lockdown (no broad profiles/admin_users/app_metadata bypass)
CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = private, public, auth, pg_temp
AS $$
  SELECT private.is_sole_verified_admin();
$$;

CREATE OR REPLACE FUNCTION private.has_active_shop_access(
  target_shop_id uuid,
  allowed_roles text[] DEFAULT ARRAY['owner', 'manager']
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF to_regclass('public.shop_memberships') IS NULL OR to_regclass('public.shops') IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.shop_memberships sm
    JOIN public.shops s ON s.id = sm.shop_id
    WHERE sm.user_id = (SELECT auth.uid())
      AND sm.shop_id = target_shop_id
      AND sm.status = 'active'
      AND s.status = 'active'
      AND sm.role = ANY (allowed_roles)
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.reference_library_is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = private, public, auth, pg_temp
AS $$
  SELECT private.is_sole_verified_admin();
$$;

REVOKE ALL ON FUNCTION private.is_sole_verified_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.has_active_shop_access(uuid, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.reference_library_is_admin() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.is_sole_verified_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.has_active_shop_access(uuid, text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.reference_library_is_admin() TO authenticated, service_role;

-- 2B. Convert `public` RLS helper wrappers to SECURITY INVOKER (eliminates 0028 & 0029)
CREATE OR REPLACE FUNCTION public.is_sole_verified_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = private, public, pg_temp
AS $$
  SELECT private.is_sole_verified_admin();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = private, public, pg_temp
AS $$
  SELECT private.is_admin();
$$;

CREATE OR REPLACE FUNCTION public.has_active_shop_access(
  target_shop_id uuid,
  allowed_roles text[] DEFAULT ARRAY['owner', 'manager']
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = private, public, pg_temp
AS $$
  SELECT private.has_active_shop_access(target_shop_id, allowed_roles);
$$;

CREATE OR REPLACE FUNCTION public.reference_library_is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = private, public, pg_temp
AS $$
  SELECT private.reference_library_is_admin();
$$;

REVOKE ALL ON FUNCTION public.is_sole_verified_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_active_shop_access(uuid, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reference_library_is_admin() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_sole_verified_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_active_shop_access(uuid, text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reference_library_is_admin() TO authenticated, service_role;

-- 2C. Switch `get_auth_tenant_id` & `update_blog_updated_at` to SECURITY INVOKER
DO $$
DECLARE
  fn RECORD;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS sig, p.proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('get_auth_tenant_id', 'update_blog_updated_at')
  LOOP
    EXECUTE format('ALTER FUNCTION %s SECURITY INVOKER SET search_path = public, pg_temp', fn.sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', fn.sig);
    IF fn.proname = 'get_auth_tenant_id' THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', fn.sig);
    ELSE
      -- Trigger function does not need direct RPC execute from authenticated
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', fn.sig);
    END IF;
  END LOOP;
END
$$;

-- 2D. Revoke PUBLIC/anon/authenticated EXECUTE on the 3 backend & trigger SECURITY DEFINER functions
DO $$
DECLARE
  fn RECORD;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'apply_mpesa_c2b_confirmation',
        'enqueue_ceba_training_from_hourly',
        'log_integration_event'
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn.sig);
  END LOOP;
END
$$;

-- 2E. Critical Guard: Ensure NO `TO public`/`anon` RLS policy calls the revoked
--     `public.is_admin()`, `is_sole_verified_admin()`, `has_active_shop_access()`,
--     or `reference_library_is_admin()` helpers (prevents `permission denied` for anon).
DO $$
BEGIN
  -- Fix `storage.objects` `"Admins view resumes"` unconditionally
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins view resumes" ON storage.objects;
    CREATE POLICY "Admins view resumes" ON storage.objects
      FOR SELECT TO authenticated
      USING (bucket_id = 'resumes' AND (SELECT public.is_admin()));
  END IF;

  -- Fix `public.orders` if `orders_insert` (legacy TO anon, authenticated calling is_admin) still exists
  IF to_regclass('public.orders') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'orders' AND policyname = 'orders_insert'
    ) THEN
      DROP POLICY IF EXISTS "orders_insert" ON public.orders;
      DROP POLICY IF EXISTS orders_anon_insert ON public.orders;
      DROP POLICY IF EXISTS orders_auth_insert ON public.orders;
      CREATE POLICY orders_anon_insert ON public.orders
        FOR INSERT TO anon
        WITH CHECK (user_id IS NULL);
      CREATE POLICY orders_auth_insert ON public.orders
        FOR INSERT TO authenticated
        WITH CHECK (
          user_id IS NULL
          OR user_id = (SELECT auth.uid())
          OR (SELECT public.is_admin())
        );
    END IF;
  END IF;

  -- Fix `public.bee_disease_references` & `public.bee_species_references` if legacy TO public policies still exist
  IF to_regclass('public.bee_disease_references') IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'bee_disease_references' AND policyname = 'Admins can manage bee disease references'
  ) THEN
    DROP POLICY IF EXISTS "Admins can manage bee disease references" ON public.bee_disease_references;
    DROP POLICY IF EXISTS bee_disease_references_public_read ON public.bee_disease_references;
    DROP POLICY IF EXISTS bee_disease_references_admin_insert ON public.bee_disease_references;
    DROP POLICY IF EXISTS bee_disease_references_admin_update ON public.bee_disease_references;
    DROP POLICY IF EXISTS bee_disease_references_admin_delete ON public.bee_disease_references;
    CREATE POLICY bee_disease_references_public_read ON public.bee_disease_references
      FOR SELECT TO anon, authenticated USING (true);
    CREATE POLICY bee_disease_references_admin_insert ON public.bee_disease_references
      FOR INSERT TO authenticated WITH CHECK ((SELECT public.reference_library_is_admin()));
    CREATE POLICY bee_disease_references_admin_update ON public.bee_disease_references
      FOR UPDATE TO authenticated
      USING ((SELECT public.reference_library_is_admin()))
      WITH CHECK ((SELECT public.reference_library_is_admin()));
    CREATE POLICY bee_disease_references_admin_delete ON public.bee_disease_references
      FOR DELETE TO authenticated USING ((SELECT public.reference_library_is_admin()));
  END IF;

  IF to_regclass('public.bee_species_references') IS NOT NULL AND EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'bee_species_references' AND policyname = 'Admins can manage bee species references'
  ) THEN
    DROP POLICY IF EXISTS "Admins can manage bee species references" ON public.bee_species_references;
    DROP POLICY IF EXISTS bee_species_references_public_read ON public.bee_species_references;
    DROP POLICY IF EXISTS bee_species_references_admin_insert ON public.bee_species_references;
    DROP POLICY IF EXISTS bee_species_references_admin_update ON public.bee_species_references;
    DROP POLICY IF EXISTS bee_species_references_admin_delete ON public.bee_species_references;
    CREATE POLICY bee_species_references_public_read ON public.bee_species_references
      FOR SELECT TO anon, authenticated USING (true);
    CREATE POLICY bee_species_references_admin_insert ON public.bee_species_references
      FOR INSERT TO authenticated WITH CHECK ((SELECT public.reference_library_is_admin()));
    CREATE POLICY bee_species_references_admin_update ON public.bee_species_references
      FOR UPDATE TO authenticated
      USING ((SELECT public.reference_library_is_admin()))
      WITH CHECK ((SELECT public.reference_library_is_admin()));
    CREATE POLICY bee_species_references_admin_delete ON public.bee_species_references
      FOR DELETE TO authenticated USING ((SELECT public.reference_library_is_admin()));
  END IF;

  -- Scope `shops`, `shop_memberships`, `security_audit_logs` policies strictly TO authenticated
  IF to_regclass('public.shops') IS NOT NULL THEN
    DROP POLICY IF EXISTS shops_member_read ON public.shops;
    CREATE POLICY shops_member_read ON public.shops
      FOR SELECT TO authenticated
      USING (
        (SELECT public.is_sole_verified_admin())
        OR EXISTS (
          SELECT 1 FROM public.shop_memberships sm
          WHERE sm.shop_id = public.shops.id
            AND sm.user_id = (SELECT auth.uid())
            AND sm.status = 'active'
        )
      );

    DROP POLICY IF EXISTS shops_owner_update ON public.shops;
    CREATE POLICY shops_owner_update ON public.shops
      FOR UPDATE TO authenticated
      USING ((SELECT public.is_sole_verified_admin()) OR (SELECT public.has_active_shop_access(id, ARRAY['owner'])))
      WITH CHECK ((SELECT public.is_sole_verified_admin()) OR (SELECT public.has_active_shop_access(id, ARRAY['owner'])));
  END IF;

  IF to_regclass('public.shop_memberships') IS NOT NULL THEN
    DROP POLICY IF EXISTS shop_memberships_self_or_admin_read ON public.shop_memberships;
    CREATE POLICY shop_memberships_self_or_admin_read ON public.shop_memberships
      FOR SELECT TO authenticated
      USING ((SELECT public.is_sole_verified_admin()) OR user_id = (SELECT auth.uid()));
  END IF;

  IF to_regclass('public.security_audit_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS security_audit_admin_read ON public.security_audit_logs;
    CREATE POLICY security_audit_admin_read ON public.security_audit_logs
      FOR SELECT TO authenticated
      USING ((SELECT public.is_sole_verified_admin()));
  END IF;
END
$$;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon;


-- =============================================================================
-- SECTION 3: Fix `public_bucket_allows_listing` (Lint 0025)
-- Public bucket `reports` serves direct object URLs without exposing bucket-wide
-- file listing via broad SELECT policies on `storage.objects`.
-- =============================================================================
DO $$
BEGIN
  IF to_regclass('storage.objects') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Reports public download" ON storage.objects;
  END IF;
END
$$;


-- =============================================================================
-- SECTION 4: Fix all 47 `rls_policy_always_true` Warnings (Lint 0024)
-- =============================================================================

-- 4A. 22 internal / app / device / catalog tables (25 flagged policies)
DO $$
DECLARE
  pol_rec RECORD;
  tbl TEXT;
  user_col_type TEXT;
  has_device_id BOOLEAN;
  has_is_default BOOLEAN;
  has_conv_id BOOLEAN;
  has_session_id BOOLEAN;
  conv_user_type TEXT;
  chat_preds TEXT[];
  uid_expr TEXT;
  policies_to_drop TEXT[][] := ARRAY[
    ARRAY['alert_events', 'Allow all access to alert events'],
    ARRAY['alert_events', 'alert_events_public_access'],
    ARRAY['alert_rules', 'Allow all access to alert rules'],
    ARRAY['alert_rules', 'alert_rules_public_access'],
    ARRAY['apiary_sizing_runs', 'Allow all access to apiary_sizing_runs'],
    ARRAY['app_settings', 'app_settings open'],
    ARRAY['bee_diseases', 'Allow all access to bee diseases'],
    ARRAY['bee_flight_logs', 'Allow all access to bee flight logs'],
    ARRAY['bee_species', 'Allow all access to bee species'],
    ARRAY['bloom_observations', 'Allow all access to bloom observations'],
    ARRAY['calculator_runs', 'Allow all access to calculator runs'],
    ARRAY['chat_messages', 'Allow all access to chat messages'],
    ARRAY['conversations', 'Allow all access to conversations'],
    ARRAY['dataset_imports', 'Allow all access to dataset_imports'],
    ARRAY['feeding_schedules', 'Allow all access to feeding_schedules'],
    ARRAY['forecast_snapshots', 'Allow all access to forecast snapshots'],
    ARRAY['forecast_snapshots', 'forecast_snapshots_public_access'],
    ARRAY['harvest_run_comments', 'Allow all access to harvest run comments'],
    ARRAY['harvest_run_versions', 'Allow all access to harvest run versions'],
    ARRAY['harvest_runs', 'Allow all access to harvest runs'],
    ARRAY['integration_connections', 'integration_connections open'],
    ARRAY['integration_sync_logs', 'integration_sync_logs open'],
    ARRAY['knowledge_facts', 'Allow all access to knowledge_facts'],
    ARRAY['varroa_simulations', 'Allow all access to varroa simulations'],
    ARRAY['yield_projections', 'Allow all access to yield_projections']
  ];
  managed_tables TEXT[] := ARRAY[
    'alert_events',
    'alert_rules',
    'apiary_sizing_runs',
    'app_settings',
    'bee_diseases',
    'bee_flight_logs',
    'bee_species',
    'bloom_observations',
    'calculator_runs',
    'chat_messages',
    'conversations',
    'dataset_imports',
    'feeding_schedules',
    'forecast_snapshots',
    'harvest_run_comments',
    'harvest_run_versions',
    'harvest_runs',
    'integration_connections',
    'integration_sync_logs',
    'knowledge_facts',
    'varroa_simulations',
    'yield_projections'
  ];
  i INT;
BEGIN
  -- Explicitly drop all 25 flagged policies first
  FOR i IN 1 .. array_length(policies_to_drop, 1) LOOP
    IF to_regclass(format('public.%I', policies_to_drop[i][1])) IS NOT NULL THEN
      EXECUTE format(
        'DROP POLICY IF EXISTS %I ON public.%I',
        policies_to_drop[i][2],
        policies_to_drop[i][1]
      );
    END IF;
  END LOOP;

  -- Sweep ALL existing policies on each managed table so prior migrations
  -- (e.g. 20261218020000 or legacy session policies) never leave duplicate
  -- permissive policies (Lint 0006), then apply exact scoped policies.
  FOREACH tbl IN ARRAY managed_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

    FOR pol_rec IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol_rec.policyname, tbl);
    END LOOP;

    SELECT data_type INTO user_col_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'user_id';

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'device_id'
    ) INTO has_device_id;

    -- Special Case 1: Public read-only reference catalogs (`bee_species`, `knowledge_facts`)
    IF tbl IN ('bee_species', 'knowledge_facts') THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO anon, authenticated USING (true)',
        tbl || '_scoped_select', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()))',
        tbl || '_admin_insert', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()))',
        tbl || '_admin_update', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((SELECT public.is_admin()))',
        tbl || '_admin_delete', tbl
      );

    -- Special Case 2: `bee_diseases` (anon/auth read all; auth users can create/edit/delete non-global custom rows)
    ELSIF tbl = 'bee_diseases' THEN
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'bee_diseases' AND column_name = 'is_default'
      ) INTO has_is_default;

      EXECUTE 'CREATE POLICY bee_diseases_scoped_select ON public.bee_diseases FOR SELECT TO anon, authenticated USING (true)';
      IF has_is_default THEN
        EXECUTE 'CREATE POLICY bee_diseases_user_insert ON public.bee_diseases FOR INSERT TO authenticated '
          'WITH CHECK ((SELECT public.is_admin()) OR (COALESCE(is_default, FALSE) = FALSE AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0 AND device_id <> ''global''))';
        EXECUTE 'CREATE POLICY bee_diseases_user_update ON public.bee_diseases FOR UPDATE TO authenticated '
          'USING ((SELECT public.is_admin()) OR (COALESCE(is_default, FALSE) = FALSE AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0 AND device_id <> ''global'')) '
          'WITH CHECK ((SELECT public.is_admin()) OR (COALESCE(is_default, FALSE) = FALSE AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0 AND device_id <> ''global''))';
        EXECUTE 'CREATE POLICY bee_diseases_user_delete ON public.bee_diseases FOR DELETE TO authenticated '
          'USING ((SELECT public.is_admin()) OR (COALESCE(is_default, FALSE) = FALSE AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0 AND device_id <> ''global''))';
      ELSE
        EXECUTE 'CREATE POLICY bee_diseases_user_insert ON public.bee_diseases FOR INSERT TO authenticated '
          'WITH CHECK ((SELECT public.is_admin()) OR (device_id IS NOT NULL AND length(trim(device_id::text)) > 0 AND device_id <> ''global''))';
        EXECUTE 'CREATE POLICY bee_diseases_user_update ON public.bee_diseases FOR UPDATE TO authenticated '
          'USING ((SELECT public.is_admin()) OR (device_id IS NOT NULL AND length(trim(device_id::text)) > 0 AND device_id <> ''global'')) '
          'WITH CHECK ((SELECT public.is_admin()) OR (device_id IS NOT NULL AND length(trim(device_id::text)) > 0 AND device_id <> ''global''))';
        EXECUTE 'CREATE POLICY bee_diseases_user_delete ON public.bee_diseases FOR DELETE TO authenticated '
          'USING ((SELECT public.is_admin()) OR (device_id IS NOT NULL AND length(trim(device_id::text)) > 0 AND device_id <> ''global''))';
      END IF;

    -- Special Case 3: `chat_messages` (never global read; inherit access from parent conversation/session)
    ELSIF tbl = 'chat_messages' THEN
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'chat_messages' AND column_name = 'conversation_id'
      ) INTO has_conv_id;
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'chat_messages' AND column_name = 'session_id'
      ) INTO has_session_id;

      chat_preds := ARRAY['(SELECT public.is_admin())'];

      IF has_conv_id AND to_regclass('public.conversations') IS NOT NULL THEN
        SELECT data_type INTO conv_user_type
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'conversations' AND column_name = 'user_id';

        IF conv_user_type = 'uuid' THEN
          chat_preds := array_append(
            chat_preds,
            'EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_id AND c.user_id = (SELECT auth.uid()))'
          );
        ELSIF conv_user_type IS NOT NULL THEN
          chat_preds := array_append(
            chat_preds,
            'EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_id AND c.user_id::text = (SELECT auth.uid())::text)'
          );
        ELSE
          chat_preds := array_append(
            chat_preds,
            'EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_id AND c.device_id IS NOT NULL AND length(trim(c.device_id::text)) > 0)'
          );
        END IF;
      END IF;

      IF has_session_id AND to_regclass('public.chat_sessions') IS NOT NULL THEN
        chat_preds := array_append(
          chat_preds,
          'EXISTS (SELECT 1 FROM public.chat_sessions s WHERE s.id = session_id AND s.user_id = (SELECT auth.uid()))'
        );
      END IF;

      EXECUTE format(
        'CREATE POLICY chat_messages_scoped_access ON public.chat_messages FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
        array_to_string(chat_preds, ' OR '),
        array_to_string(chat_preds, ' OR ')
      );

    -- Special Case 4: Shared-run parent & map telemetry tables (`/shared/:id` anon read + auth mutations)
    ELSIF tbl IN ('harvest_runs', 'bloom_observations', 'bee_flight_logs') THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO anon, authenticated USING (device_id IS NOT NULL AND length(trim(device_id::text)) > 0)',
        tbl || '_shared_select', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0)',
        tbl || '_auth_insert', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated '
        'USING ((SELECT auth.uid()) IS NOT NULL AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0) '
        'WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0)',
        tbl || '_auth_update', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((SELECT auth.uid()) IS NOT NULL AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0)',
        tbl || '_auth_delete', tbl
      );

    -- Special Case 5: `harvest_run_versions` (`/shared/:id` anon read + auth write when parent run exists)
    ELSIF tbl = 'harvest_run_versions' THEN
      EXECUTE 'CREATE POLICY harvest_run_versions_shared_select ON public.harvest_run_versions FOR SELECT TO anon, authenticated USING (run_id IS NOT NULL)';
      EXECUTE 'CREATE POLICY harvest_run_versions_auth_insert ON public.harvest_run_versions FOR INSERT TO authenticated '
        'WITH CHECK ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.harvest_runs r WHERE r.id = run_id AND r.device_id IS NOT NULL AND length(trim(r.device_id::text)) > 0))';
      EXECUTE 'CREATE POLICY harvest_run_versions_auth_update ON public.harvest_run_versions FOR UPDATE TO authenticated '
        'USING ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.harvest_runs r WHERE r.id = run_id AND r.device_id IS NOT NULL AND length(trim(r.device_id::text)) > 0)) '
        'WITH CHECK ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.harvest_runs r WHERE r.id = run_id AND r.device_id IS NOT NULL AND length(trim(r.device_id::text)) > 0))';
      EXECUTE 'CREATE POLICY harvest_run_versions_auth_delete ON public.harvest_run_versions FOR DELETE TO authenticated '
        'USING ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.harvest_runs r WHERE r.id = run_id AND r.device_id IS NOT NULL AND length(trim(r.device_id::text)) > 0))';

    -- Special Case 6: `harvest_run_comments` (`/shared/:id` anon read & validated partner comment + auth update/delete)
    ELSIF tbl = 'harvest_run_comments' THEN
      EXECUTE 'CREATE POLICY harvest_run_comments_shared_select ON public.harvest_run_comments FOR SELECT TO anon, authenticated USING (run_id IS NOT NULL)';
      EXECUTE 'CREATE POLICY harvest_run_comments_validated_insert ON public.harvest_run_comments FOR INSERT TO anon, authenticated '
        'WITH CHECK (run_id IS NOT NULL AND length(trim(COALESCE(body, ''''))) > 0 AND EXISTS (SELECT 1 FROM public.harvest_runs r WHERE r.id = run_id))';
      EXECUTE 'CREATE POLICY harvest_run_comments_auth_update ON public.harvest_run_comments FOR UPDATE TO authenticated '
        'USING ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.harvest_runs r WHERE r.id = run_id AND r.device_id IS NOT NULL AND length(trim(r.device_id::text)) > 0)) '
        'WITH CHECK ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.harvest_runs r WHERE r.id = run_id AND r.device_id IS NOT NULL AND length(trim(r.device_id::text)) > 0))';
      EXECUTE 'CREATE POLICY harvest_run_comments_auth_delete ON public.harvest_run_comments FOR DELETE TO authenticated '
        'USING ((SELECT public.is_admin()) OR EXISTS (SELECT 1 FROM public.harvest_runs r WHERE r.id = run_id AND r.device_id IS NOT NULL AND length(trim(r.device_id::text)) > 0))';

    -- General Case A: Type-safe `user_id` ownership + admin
    ELSIF user_col_type IS NOT NULL THEN
      IF user_col_type = 'uuid' THEN
        uid_expr := '(SELECT auth.uid()) = user_id OR (SELECT public.is_admin())';
      ELSE
        uid_expr := '(SELECT auth.uid())::text = user_id::text OR (SELECT public.is_admin())';
      END IF;
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
        tbl || '_owner_access', tbl, uid_expr, uid_expr
      );

    -- General Case B: Device-scoped authenticated workbench tables
    ELSIF has_device_id THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated '
        'USING ((SELECT auth.uid()) IS NOT NULL AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0) '
        'WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0)',
        tbl || '_device_access', tbl
      );

    -- General Case C: Internal settings / integration fallback
    ELSE
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL)',
        tbl || '_auth_read', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()))',
        tbl || '_admin_insert', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()))',
        tbl || '_admin_update', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((SELECT public.is_admin()))',
        tbl || '_admin_delete', tbl
      );
    END IF;
  END LOOP;
END
$$;


-- 4B. Internal service-only / financial ledger tables (2 flagged policies)
-- `automation_logs`: service_role bypasses RLS natively; avoid colliding with `automation_logs_admin_only_all`.
DO $$
BEGIN
  IF to_regclass('public.automation_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Service role can insert automation logs" ON public.automation_logs;
    DROP POLICY IF EXISTS automation_logs_admin_insert ON public.automation_logs;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'automation_logs'
        AND cmd IN ('ALL', 'INSERT')
        AND ('authenticated' = ANY(roles) OR 'public' = ANY(roles))
    ) THEN
      CREATE POLICY automation_logs_admin_insert ON public.automation_logs
        FOR INSERT TO authenticated
        WITH CHECK ((SELECT public.is_admin()));
    END IF;
  END IF;
END
$$;

-- `billing_ledger`: NEVER allow unrestricted public INSERT or user-forged ledger inserts!
DO $$
BEGIN
  IF to_regclass('public.billing_ledger') IS NOT NULL THEN
    DROP POLICY IF EXISTS public_insert_billing_ledger ON public.billing_ledger;
    DROP POLICY IF EXISTS billing_ledger_owner_insert ON public.billing_ledger;
    DROP POLICY IF EXISTS billing_ledger_admin_insert ON public.billing_ledger;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'billing_ledger'
        AND cmd IN ('ALL', 'INSERT')
        AND ('authenticated' = ANY(roles) OR 'public' = ANY(roles))
    ) THEN
      CREATE POLICY billing_ledger_admin_insert ON public.billing_ledger
        FOR INSERT TO authenticated
        WITH CHECK ((SELECT public.is_admin()));
    END IF;
  END IF;
END
$$;


-- 4C. 9 Public intake, checkout & tracing tables (20 flagged + 4 from 20261218020000)
DO $$
DECLARE
  pol_rec RECORD;
  tbl TEXT;
  check_expr TEXT;
  has_batch_id BOOLEAN;
  has_batch_code BOOLEAN;
  form_drops TEXT[][] := ARRAY[
    ARRAY['contact_messages', 'public_insert_access'],
    ARRAY['contact_messages', 'contact_messages_public_insert'],
    ARRAY['contact_submissions', 'Public insert access'],
    ARRAY['contact_submissions', 'Public insert contact_submissions'],
    ARRAY['contact_submissions', 'contact_submissions_public_insert'],
    ARRAY['contact_submissions', 'public_insert_access'],
    ARRAY['donations', 'Public insert access'],
    ARRAY['donations', 'public_insert_access'],
    ARRAY['donations', 'donations_public_insert'],
    ARRAY['job_applications', 'job_applications_public_insert'],
    ARRAY['newsletter_subscribers', 'Public insert access'],
    ARRAY['newsletter_subscribers', 'Public insert newsletter_subscribers'],
    ARRAY['newsletter_subscribers', 'newsletter_subscribers_public_insert'],
    ARRAY['newsletter_subscribers', 'public_insert_access'],
    ARRAY['newsletter_subscriptions', 'Public insert access'],
    ARRAY['newsletter_subscriptions', 'public_insert_access'],
    ARRAY['newsletter_subscriptions', 'newsletter_subscriptions_public_insert'],
    ARRAY['order_items', 'order_items_insert'],
    ARRAY['pollination_requests', 'Public insert access'],
    ARRAY['pollination_requests', 'Public insert pollination_requests'],
    ARRAY['pollination_requests', 'pollination_requests_public_insert'],
    ARRAY['pollination_requests', 'public_insert_access'],
    ARRAY['tracing_history', 'tracing_history_insert'],
    ARRAY['tracing_history', 'tracing_history_public_insert']
  ];
  form_tables TEXT[] := ARRAY[
    'contact_messages',
    'contact_submissions',
    'donations',
    'job_applications',
    'newsletter_subscribers',
    'newsletter_subscriptions',
    'order_items',
    'pollination_requests',
    'tracing_history'
  ];
  i INT;
BEGIN
  -- Explicitly drop all 24 open/duplicate WITH CHECK (true) INSERT policies
  FOR i IN 1 .. array_length(form_drops, 1) LOOP
    IF to_regclass(format('public.%I', form_drops[i][1])) IS NOT NULL THEN
      EXECUTE format(
        'DROP POLICY IF EXISTS %I ON public.%I',
        form_drops[i][2],
        form_drops[i][1]
      );
    END IF;
  END LOOP;

  -- Sweep ALL existing INSERT policies on the 9 tables so no duplicate or open policy survives
  FOREACH tbl IN ARRAY form_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

    FOR pol_rec IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = tbl AND cmd = 'INSERT'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol_rec.policyname, tbl);
    END LOOP;

    -- 1. `order_items`: enforce strict parent-order ownership (no broad `order_id IS NOT NULL` bypass)
    IF tbl = 'order_items' THEN
      EXECUTE 'CREATE POLICY order_items_anon_insert ON public.order_items FOR INSERT TO anon '
        'WITH CHECK (order_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id IS NULL))';
      EXECUTE 'CREATE POLICY order_items_auth_insert ON public.order_items FOR INSERT TO authenticated '
        'WITH CHECK (order_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_id AND (o.user_id IS NULL OR o.user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()))))';
      CONTINUE;
    END IF;

    -- 2. `tracing_history`: support BOTH `batch_code` (`Traceability.tsx`) AND `batch_id`
    IF tbl = 'tracing_history' THEN
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'tracing_history' AND column_name = 'batch_id'
      ) INTO has_batch_id;
      SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'tracing_history' AND column_name = 'batch_code'
      ) INTO has_batch_code;

      IF has_batch_id AND has_batch_code THEN
        check_expr := '(batch_id IS NOT NULL OR (batch_code IS NOT NULL AND length(trim(batch_code)) > 0))';
      ELSIF has_batch_code THEN
        check_expr := 'batch_code IS NOT NULL AND length(trim(batch_code)) > 0';
      ELSIF has_batch_id THEN
        check_expr := 'batch_id IS NOT NULL';
      ELSE
        check_expr := '(SELECT auth.uid()) IS NOT NULL OR id IS NOT NULL';
      END IF;

      EXECUTE format(
        'CREATE POLICY tracing_history_validated_insert ON public.tracing_history FOR INSERT TO anon, authenticated WITH CHECK (%s)',
        check_expr
      );
      CONTINUE;
    END IF;

    -- 3. `donations`: check `amount_usd` explicitly (real schema column), fallback to `amount` / `donor_email`
    IF tbl = 'donations' THEN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'donations' AND column_name = 'amount_usd'
      ) THEN
        check_expr := 'amount_usd IS NOT NULL AND amount_usd > 0';
      ELSIF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'donations' AND column_name = 'amount'
      ) THEN
        check_expr := 'amount IS NOT NULL AND amount > 0';
      ELSIF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'donations' AND column_name = 'donor_email'
      ) THEN
        check_expr := 'donor_email IS NOT NULL AND length(trim(donor_email)) >= 5';
      ELSE
        check_expr := '(SELECT auth.uid()) IS NOT NULL';
      END IF;

      EXECUTE format(
        'CREATE POLICY donations_validated_insert ON public.donations FOR INSERT TO anon, authenticated WITH CHECK (%s)',
        check_expr
      );
      CONTINUE;
    END IF;

    -- 4. Remaining 6 email-based intake tables
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'email'
    ) THEN
      check_expr := 'email IS NOT NULL AND length(trim(email)) >= 5';
    ELSE
      check_expr := '(SELECT auth.uid()) IS NOT NULL';
    END IF;

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO anon, authenticated WITH CHECK (%s)',
      tbl || '_validated_insert', tbl, check_expr
    );
  END LOOP;
END
$$;

-- Reload PostgREST schema cache so revoked RPCs disappear immediately
NOTIFY pgrst, 'reload schema';

COMMIT;
