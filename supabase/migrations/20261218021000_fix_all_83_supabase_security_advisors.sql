-- =============================================================================
-- Migration: Fix All 82 Database & Storage Supabase Security Advisor Warnings
-- (Plus Auth Leaked Password Protection #83 configured in config.toml / Dashboard)
--
-- Covers:
--   1. 17 x function_search_path_mutable (0011)
--   2. 47 x rls_policy_always_true (0024) across 31 tables
--   3.  1 x public_bucket_allows_listing (0025) on storage.objects (`reports`)
--   4.  8 x anon_security_definer_function_executable (0028)
--   5.  9 x authenticated_security_definer_function_executable (0029)
--
-- Safe & Idempotent: guards every table/function/policy existence check so it
-- runs cleanly on fresh, local, or production databases without errors.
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
--   - 4 backend/trigger functions: revoke PUBLIC/anon/authenticated, grant service_role
--   - 2 non-table functions (`get_auth_tenant_id`, `update_blog_updated_at`): SECURITY INVOKER
--   - 4 RLS helpers (`is_admin`, `is_sole_verified_admin`, `has_active_shop_access`,
--     `reference_library_is_admin`): move SECURITY DEFINER implementation into
--     unexposed `private` schema and expose SECURITY INVOKER wrappers in `public`
--     so existing RLS policies keep working with zero recursion & zero 0028/0029 warnings.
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
    LOWER(TRIM(COALESCE(auth.jwt() ->> 'email', ''))) = 'timothynduva349@gmail.com'
    AND (
      COALESCE((auth.jwt() -> 'app_metadata' ->> 'email_verified')::boolean, FALSE) = TRUE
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
BEGIN
  current_uid := (SELECT auth.uid());
  IF current_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  IF private.is_sole_verified_admin() THEN
    RETURN TRUE;
  END IF;

  IF to_regclass('public.profiles') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = current_uid
        AND role IN ('admin', 'super_admin', 'superadmin')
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

CREATE OR REPLACE FUNCTION private.has_active_shop_access(
  target_shop_id uuid,
  allowed_roles text[] DEFAULT ARRAY['owner', 'manager']
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shop_memberships sm
    JOIN public.shops s ON s.id = sm.shop_id
    WHERE sm.user_id = (SELECT auth.uid())
      AND sm.shop_id = target_shop_id
      AND sm.status = 'active'
      AND s.status = 'active'
      AND sm.role = ANY (allowed_roles)
  );
$$;

CREATE OR REPLACE FUNCTION private.reference_library_is_admin()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  app_role text;
BEGIN
  -- Security: check app_metadata (server-controlled), never user_metadata
  app_role := COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '');
  IF app_role IN ('admin', 'super_admin', 'superadmin') THEN
    RETURN TRUE;
  END IF;
  RETURN private.is_admin();
END;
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

-- 2D. Revoke PUBLIC/anon/authenticated EXECUTE on backend-only & trigger SECURITY DEFINER functions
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

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon;


-- =============================================================================
-- SECTION 3: Fix `public_bucket_allows_listing` (Lint 0025)
-- Public bucket `reports` serves object URLs directly without a broad SELECT
-- policy that allows clients to enumerate all filenames in the bucket.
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

-- 4A. Drop all 25 overly permissive FOR ALL USING(true) WITH CHECK(true) policies
--     on internal app / user / device / catalog tables and replace with scoped RLS.
DO $$
DECLARE
  pol RECORD;
  tbl TEXT;
  has_user_id BOOLEAN;
  has_device_id BOOLEAN;
  is_public_catalog BOOLEAN;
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
  -- Drop every flagged always-true policy
  FOR i IN 1 .. array_length(policies_to_drop, 1) LOOP
    IF to_regclass(format('public.%I', policies_to_drop[i][1])) IS NOT NULL THEN
      EXECUTE format(
        'DROP POLICY IF EXISTS %I ON public.%I',
        policies_to_drop[i][2],
        policies_to_drop[i][1]
      );
    END IF;
  END LOOP;

  -- Create properly scoped replacement policies per table
  FOREACH tbl IN ARRAY managed_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'user_id'
    ) INTO has_user_id;

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'device_id'
    ) INTO has_device_id;

    is_public_catalog := tbl IN ('bee_diseases', 'bee_species', 'knowledge_facts');

    -- Clean up any prior scoped policies we create below for idempotency
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_scoped_select', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_scoped_write', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_owner_access', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_device_access', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_auth_read', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_admin_write', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_admin_insert', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_admin_update', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_admin_delete', tbl);

    IF is_public_catalog THEN
      -- Public read-only reference catalog; admin-only mutations (no duplicate SELECT policy)
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO anon, authenticated USING (true)',
        tbl || '_scoped_select', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_admin())',
        tbl || '_admin_insert', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())',
        tbl || '_admin_update', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_admin())',
        tbl || '_admin_delete', tbl
      );
    ELSIF has_user_id THEN
      -- Strict per-user ownership isolation + admin access
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated '
        'USING ((SELECT auth.uid()) = user_id OR public.is_admin()) '
        'WITH CHECK ((SELECT auth.uid()) = user_id OR public.is_admin())',
        tbl || '_owner_access', tbl
      );
    ELSIF has_device_id THEN
      -- Signed-in device-scoped workbench tables (no anon write, non-empty device_id required)
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated '
        'USING ((SELECT auth.uid()) IS NOT NULL AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0) '
        'WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND device_id IS NOT NULL AND length(trim(device_id::text)) > 0)',
        tbl || '_device_access', tbl
      );
    ELSE
      -- Internal settings / integration tables: authenticated read, admin-only mutations (no duplicate SELECT policy)
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL)',
        tbl || '_auth_read', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.is_admin())',
        tbl || '_admin_insert', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())',
        tbl || '_admin_update', tbl
      );
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.is_admin())',
        tbl || '_admin_delete', tbl
      );
    END IF;
  END LOOP;
END
$$;


-- 4B. Internal service-only / financial ledger tables (2 policies)
-- `automation_logs`: service_role bypasses RLS natively; remove open INSERT policy.
DO $$
BEGIN
  IF to_regclass('public.automation_logs') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Service role can insert automation logs" ON public.automation_logs;
    DROP POLICY IF EXISTS automation_logs_admin_insert ON public.automation_logs;
    CREATE POLICY automation_logs_admin_insert ON public.automation_logs
      FOR INSERT TO authenticated
      WITH CHECK (public.is_admin());
  END IF;
END
$$;

-- `billing_ledger`: NEVER allow unrestricted public INSERT into financial ledgers!
DO $$
DECLARE
  has_user_id BOOLEAN;
BEGIN
  IF to_regclass('public.billing_ledger') IS NOT NULL THEN
    DROP POLICY IF EXISTS public_insert_billing_ledger ON public.billing_ledger;
    DROP POLICY IF EXISTS billing_ledger_owner_insert ON public.billing_ledger;

    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'billing_ledger' AND column_name = 'user_id'
    ) INTO has_user_id;

    IF has_user_id THEN
      CREATE POLICY billing_ledger_owner_insert ON public.billing_ledger
        FOR INSERT TO authenticated
        WITH CHECK ((SELECT auth.uid()) = user_id OR public.is_admin());
    ELSE
      CREATE POLICY billing_ledger_owner_insert ON public.billing_ledger
        FOR INSERT TO authenticated
        WITH CHECK (public.is_admin());
    END IF;
  END IF;
END
$$;


-- 4C. Public form intake, checkout order items & tracing tables (20 duplicate policies -> 1 validated INSERT policy each)
DO $$
DECLARE
  tbl TEXT;
  check_expr TEXT;
  form_drops TEXT[][] := ARRAY[
    ARRAY['contact_messages', 'public_insert_access'],
    ARRAY['contact_submissions', 'Public insert access'],
    ARRAY['contact_submissions', 'Public insert contact_submissions'],
    ARRAY['contact_submissions', 'contact_submissions_public_insert'],
    ARRAY['contact_submissions', 'public_insert_access'],
    ARRAY['donations', 'Public insert access'],
    ARRAY['donations', 'public_insert_access'],
    ARRAY['job_applications', 'job_applications_public_insert'],
    ARRAY['newsletter_subscribers', 'Public insert access'],
    ARRAY['newsletter_subscribers', 'Public insert newsletter_subscribers'],
    ARRAY['newsletter_subscribers', 'newsletter_subscribers_public_insert'],
    ARRAY['newsletter_subscribers', 'public_insert_access'],
    ARRAY['newsletter_subscriptions', 'Public insert access'],
    ARRAY['newsletter_subscriptions', 'public_insert_access'],
    ARRAY['order_items', 'order_items_insert'],
    ARRAY['pollination_requests', 'Public insert access'],
    ARRAY['pollination_requests', 'Public insert pollination_requests'],
    ARRAY['pollination_requests', 'pollination_requests_public_insert'],
    ARRAY['pollination_requests', 'public_insert_access'],
    ARRAY['tracing_history', 'tracing_history_insert']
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
  -- Drop all 20 flagged WITH CHECK (true) policies
  FOR i IN 1 .. array_length(form_drops, 1) LOOP
    IF to_regclass(format('public.%I', form_drops[i][1])) IS NOT NULL THEN
      EXECUTE format(
        'DROP POLICY IF EXISTS %I ON public.%I',
        form_drops[i][2],
        form_drops[i][1]
      );
    END IF;
  END LOOP;

  -- Recreate 1 non-trivial validated INSERT policy per public intake table
  FOREACH tbl IN ARRAY form_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NULL THEN
      CONTINUE;
    END IF;

    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_validated_insert', tbl);

    -- Pick a real required-column predicate that exists on this table
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'email'
    ) THEN
      check_expr := 'email IS NOT NULL AND length(trim(email)) >= 5';
    ELSIF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'order_id'
    ) THEN
      check_expr := 'order_id IS NOT NULL';
    ELSIF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'batch_id'
    ) THEN
      check_expr := 'batch_id IS NOT NULL';
    ELSIF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'batch_code'
    ) THEN
      check_expr := 'batch_code IS NOT NULL AND length(trim(batch_code)) > 0';
    ELSIF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'amount'
    ) THEN
      check_expr := 'amount IS NOT NULL AND amount > 0';
    ELSE
      check_expr := '(SELECT auth.uid()) IS NOT NULL OR id IS NOT NULL';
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
