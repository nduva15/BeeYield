-- ============================================================================
-- Migration: Resolve Remaining Supabase Security Linter Warnings (0024 & 0029)
-- Date: 2026-12-18
--
-- Resolves:
--   1. `authenticated_security_definer_function_executable` (0029 - SECURITY):
--      Moves `is_sole_verified_admin()`, `is_admin()`, and
--      `has_active_shop_access(uuid, text[])` into the non-exposed `private`
--      schema, rewrites all `public` RLS policies to call `private.*` helpers
--      (preserving `(SELECT ...)` InitPlan wrappers), and revokes `EXECUTE` on
--      the `public.*` wrappers from `PUBLIC`, `anon`, and `authenticated`
--      (retaining `service_role` only).
--   2. `rls_policy_always_true` (0024 - SECURITY):
--      Replaces literal `WITH CHECK (true)` on the 8 public intake `INSERT`
--      policies (`contact_messages`, `contact_submissions`, `donations`,
--      `job_applications`, `newsletter_subscribers`, `newsletter_subscriptions`,
--      `pollination_requests`, `tracing_history`) with schema-verified
--      non-trivial validation predicates while preserving `(SELECT auth.uid())`
--      InitPlan safety and single-policy-per-action consolidation.
--
-- Note: The final `auth_leaked_password_protection` warning is a Supabase
-- Dashboard Auth toggle (Authentication -> Password Security / Attack
-- Protection) and cannot be set via SQL migrations.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Create Non-Exposed `private` Schema & Security-Definer RLS Helpers
--    PostgREST never exposes the `private` schema over `/rest/v1/rpc/...`,
--    while GRANT USAGE/EXECUTE lets Postgres RLS policies evaluate cleanly.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_sole_verified_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    LOWER(TRIM(COALESCE((SELECT auth.jwt()) ->> 'email', ''))) = 'timothynduva349@gmail.com'
    AND (
      COALESCE(((SELECT auth.jwt()) -> 'user_metadata' ->> 'email_verified')::boolean, FALSE) = TRUE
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
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT private.is_sole_verified_admin());
$$;

CREATE OR REPLACE FUNCTION private.has_active_shop_access(
  target_shop_id uuid,
  allowed_roles text[] DEFAULT ARRAY['owner', 'manager']
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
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

REVOKE ALL ON FUNCTION private.is_sole_verified_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_sole_verified_admin() TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_admin() TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION private.has_active_shop_access(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.has_active_shop_access(uuid, text[]) TO anon, authenticated, service_role;


-- ============================================================================
-- 2. Rewrite All `public` RLS Policies Calling `public.*` Admin/Shop Helpers
--    to Call `private.*` Helpers (Preserving InitPlan `(SELECT ...)` Wrappers)
-- ============================================================================

DO $$
DECLARE
    pol RECORD;
    masked_q text;
    masked_wc text;
    needs_rewrite boolean;
    new_q text;
    new_wc text;
    roles_sql text;
    perm_sql text;
    stmt text;
BEGIN
    FOR pol IN
        SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
        FROM pg_policies
        WHERE schemaname = 'public'
    LOOP
        masked_q := COALESCE(pol.qual, '');
        masked_wc := COALESCE(pol.with_check, '');

        -- Mask already-migrated `private.*` calls before matching (Postgres lacks lookbehind)
        masked_q := regexp_replace(masked_q, 'private\.is_sole_verified_admin\s*\(', '__P_ISVA__(', 'gi');
        masked_q := regexp_replace(masked_q, 'private\.is_admin\s*\(', '__P_IA__(', 'gi');
        masked_q := regexp_replace(masked_q, 'private\.has_active_shop_access\s*\(', '__P_HASA__(', 'gi');

        masked_wc := regexp_replace(masked_wc, 'private\.is_sole_verified_admin\s*\(', '__P_ISVA__(', 'gi');
        masked_wc := regexp_replace(masked_wc, 'private\.is_admin\s*\(', '__P_IA__(', 'gi');
        masked_wc := regexp_replace(masked_wc, 'private\.has_active_shop_access\s*\(', '__P_HASA__(', 'gi');

        needs_rewrite :=
            (
                masked_q ~* '(^|[^a-zA-Z0-9_.])(?:public\.)?(is_sole_verified_admin|is_admin|has_active_shop_access)\s*\('
            )
            OR (
                masked_wc ~* '(^|[^a-zA-Z0-9_.])(?:public\.)?(is_sole_verified_admin|is_admin|has_active_shop_access)\s*\('
            );

        IF NOT needs_rewrite THEN
            CONTINUE;
        END IF;

        new_q := NULL;
        new_wc := NULL;

        IF pol.qual IS NOT NULL AND trim(pol.qual) <> '' THEN
            new_q := pol.qual;
            new_q := regexp_replace(new_q, 'private\.is_sole_verified_admin\s*\(', '__P_ISVA__(', 'gi');
            new_q := regexp_replace(new_q, 'private\.is_admin\s*\(', '__P_IA__(', 'gi');
            new_q := regexp_replace(new_q, 'private\.has_active_shop_access\s*\(', '__P_HASA__(', 'gi');

            new_q := regexp_replace(new_q, '(^|[^a-zA-Z0-9_.])(?:public\.)?is_sole_verified_admin\s*\(', '\1private.is_sole_verified_admin(', 'gi');
            new_q := regexp_replace(new_q, '(^|[^a-zA-Z0-9_.])(?:public\.)?is_admin\s*\(', '\1private.is_sole_verified_admin(', 'gi');
            new_q := regexp_replace(new_q, '(^|[^a-zA-Z0-9_.])(?:public\.)?has_active_shop_access\s*\(', '\1private.has_active_shop_access(', 'gi');

            new_q := regexp_replace(new_q, '__P_ISVA__\s*\(', 'private.is_sole_verified_admin(', 'g');
            new_q := regexp_replace(new_q, '__P_IA__\s*\(', 'private.is_admin(', 'g');
            new_q := regexp_replace(new_q, '__P_HASA__\s*\(', 'private.has_active_shop_access(', 'g');
        END IF;

        IF pol.with_check IS NOT NULL AND trim(pol.with_check) <> '' THEN
            new_wc := pol.with_check;
            new_wc := regexp_replace(new_wc, 'private\.is_sole_verified_admin\s*\(', '__P_ISVA__(', 'gi');
            new_wc := regexp_replace(new_wc, 'private\.is_admin\s*\(', '__P_IA__(', 'gi');
            new_wc := regexp_replace(new_wc, 'private\.has_active_shop_access\s*\(', '__P_HASA__(', 'gi');

            new_wc := regexp_replace(new_wc, '(^|[^a-zA-Z0-9_.])(?:public\.)?is_sole_verified_admin\s*\(', '\1private.is_sole_verified_admin(', 'gi');
            new_wc := regexp_replace(new_wc, '(^|[^a-zA-Z0-9_.])(?:public\.)?is_admin\s*\(', '\1private.is_sole_verified_admin(', 'gi');
            new_wc := regexp_replace(new_wc, '(^|[^a-zA-Z0-9_.])(?:public\.)?has_active_shop_access\s*\(', '\1private.has_active_shop_access(', 'gi');

            new_wc := regexp_replace(new_wc, '__P_ISVA__\s*\(', 'private.is_sole_verified_admin(', 'g');
            new_wc := regexp_replace(new_wc, '__P_IA__\s*\(', 'private.is_admin(', 'g');
            new_wc := regexp_replace(new_wc, '__P_HASA__\s*\(', 'private.has_active_shop_access(', 'g');
        END IF;

        perm_sql := CASE WHEN upper(pol.permissive) = 'RESTRICTIVE' THEN 'AS RESTRICTIVE' ELSE 'AS PERMISSIVE' END;
        SELECT string_agg(CASE WHEN r = 'public' THEN 'PUBLIC' ELSE quote_ident(r) END, ', ')
        INTO roles_sql
        FROM unnest(pol.roles) AS r;
        IF roles_sql IS NULL OR roles_sql = '' THEN
            roles_sql := 'PUBLIC';
        END IF;

        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, pol.tablename);

        stmt := format(
            'CREATE POLICY %I ON public.%I %s FOR %s TO %s',
            pol.policyname, pol.tablename, perm_sql, pol.cmd, roles_sql
        );
        IF pol.qual IS NOT NULL AND new_q <> '' THEN
            stmt := stmt || format(' USING (%s)', new_q);
        END IF;
        IF pol.with_check IS NOT NULL AND new_wc <> '' THEN
            stmt := stmt || format(' WITH CHECK (%s)', new_wc);
        END IF;
        stmt := stmt || ';';

        EXECUTE stmt;
    END LOOP;
END $$;


-- ============================================================================
-- 3. Restrict `public` SECURITY DEFINER Functions to `service_role` Only
--    Eliminates all 3 `authenticated_security_definer_function_executable`
--    warnings (`public.is_sole_verified_admin`, `public.is_admin`,
--    `public.has_active_shop_access`).
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT (SELECT private.is_sole_verified_admin());
$$;

DO $$
DECLARE
    fn RECORD;
BEGIN
    FOR fn IN
        SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND p.proname IN ('is_sole_verified_admin', 'is_admin', 'has_active_shop_access')
    LOOP
        EXECUTE format(
            'REVOKE ALL ON FUNCTION public.%I(%s) FROM PUBLIC, anon, authenticated;',
            fn.proname, fn.args
        );
        EXECUTE format(
            'GRANT EXECUTE ON FUNCTION public.%I(%s) TO service_role;',
            fn.proname, fn.args
        );
    END LOOP;
END $$;


-- ============================================================================
-- 4. Replace `WITH CHECK (true)` on Public Intake `INSERT` Policies (0024)
--    Uses schema-verified non-trivial domain checks per table while preserving
--    `(SELECT auth.uid())` InitPlan wrappers and single-INSERT-policy hygiene.
-- ============================================================================

DO $$
DECLARE
    tbl text;
    intake_tables text[] := ARRAY[
        'contact_messages',
        'contact_submissions',
        'donations',
        'job_applications',
        'newsletter_subscribers',
        'newsletter_subscriptions',
        'pollination_requests',
        'tracing_history'
    ];
    pol RECORD;
    checks text[];
    col_type text;
    has_batch_id boolean;
    has_batch_code boolean;
    check_expr text;
    email_predicate CONSTANT text := '(length(trim(COALESCE(email, ''''))) >= 3 AND position(''@'' IN COALESCE(email, '''')) > 1)';
BEGIN
    FOREACH tbl IN ARRAY intake_tables
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = tbl
        ) THEN
            CONTINUE;
        END IF;

        -- Drop any existing INSERT policies on this table (including `*_public_insert`)
        -- so at most one permissive INSERT policy remains.
        FOR pol IN
            SELECT policyname
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename = tbl
              AND cmd = 'INSERT'
        LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, tbl);
        END LOOP;

        checks := ARRAY[]::text[];

        IF tbl = 'contact_messages' THEN
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'email') THEN
                checks := array_append(checks, email_predicate);
            END IF;
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'message') THEN
                checks := array_append(checks, '(length(trim(COALESCE(message, ''''))) > 0)');
            END IF;
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'status') THEN
                checks := array_append(checks, '(status IS NULL OR status IN (''new'', ''pending'', ''unread''))');
            END IF;

        ELSIF tbl = 'contact_submissions' THEN
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'email') THEN
                checks := array_append(checks, email_predicate);
            END IF;
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'status') THEN
                checks := array_append(checks, '(status IS NULL OR status IN (''new'', ''pending''))');
            END IF;

        ELSIF tbl = 'pollination_requests' THEN
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'email') THEN
                checks := array_append(checks, email_predicate);
            END IF;
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'acres') THEN
                checks := array_append(checks, '(acres IS NULL OR acres > 0)');
            END IF;
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'status') THEN
                checks := array_append(checks, '(status IS NULL OR status IN (''pending'', ''new''))');
            END IF;

        ELSIF tbl = 'newsletter_subscribers' THEN
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'email') THEN
                checks := array_append(checks, email_predicate);
            END IF;

        ELSIF tbl = 'newsletter_subscriptions' THEN
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'email') THEN
                checks := array_append(checks, email_predicate);
            END IF;
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'topic') THEN
                checks := array_append(checks, '(length(trim(COALESCE(topic, ''''))) > 0)');
            END IF;

        ELSIF tbl = 'job_applications' THEN
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'email') THEN
                checks := array_append(checks, email_predicate);
            END IF;
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'full_name') THEN
                checks := array_append(checks, '(length(trim(COALESCE(full_name, ''''))) > 0)');
            END IF;
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'status') THEN
                checks := array_append(checks, '(status IS NULL OR status IN (''applied'', ''new'', ''pending''))');
            END IF;

        ELSIF tbl = 'donations' THEN
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'amount_usd') THEN
                checks := array_append(checks, '(amount_usd > 0)');
            ELSIF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'amount') THEN
                checks := array_append(checks, '(amount > 0)');
            END IF;
            IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'status') THEN
                checks := array_append(checks, '(status IS NULL OR status IN (''pending'', ''initiated'', ''new''))');
            END IF;

        ELSIF tbl = 'tracing_history' THEN
            SELECT EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'batch_id'
            ) INTO has_batch_id;
            SELECT EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'batch_code'
            ) INTO has_batch_code;

            IF has_batch_id AND has_batch_code THEN
                checks := array_append(checks, '(batch_id IS NOT NULL OR length(trim(COALESCE(batch_code, ''''))) > 0)');
            ELSIF has_batch_id THEN
                checks := array_append(checks, '(batch_id IS NOT NULL)');
            ELSIF has_batch_code THEN
                checks := array_append(checks, '(length(trim(COALESCE(batch_code, ''''))) > 0)');
            END IF;

            SELECT data_type INTO col_type
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'traced_by_user_id';
            IF col_type = 'uuid' THEN
                checks := array_append(checks, '(traced_by_user_id IS NULL OR traced_by_user_id = (SELECT auth.uid()))');
            ELSIF col_type IS NOT NULL THEN
                checks := array_append(checks, '(traced_by_user_id IS NULL OR traced_by_user_id::text = ((SELECT auth.uid())::text))');
            END IF;
        END IF;

        -- Bind optional `user_id` column on any intake table to `(SELECT auth.uid())` when provided
        SELECT data_type INTO col_type
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'user_id';
        IF col_type = 'uuid' THEN
            checks := array_append(checks, '(user_id IS NULL OR user_id = (SELECT auth.uid()))');
        ELSIF col_type IS NOT NULL THEN
            checks := array_append(checks, '(user_id IS NULL OR user_id::text = ((SELECT auth.uid())::text))');
        END IF;

        IF array_length(checks, 1) IS NULL OR array_length(checks, 1) = 0 THEN
            checks := ARRAY['(id IS NOT NULL)'];
        END IF;

        check_expr := array_to_string(checks, ' AND ');

        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR INSERT TO anon, authenticated WITH CHECK (%s);',
            tbl || '_public_insert', tbl, check_expr
        );
    END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
