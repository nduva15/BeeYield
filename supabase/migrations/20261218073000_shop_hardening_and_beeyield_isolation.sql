-- ============================================================================
-- Migration: Shop Hardening, Schema Alignment & BeeYield Portal Isolation
-- Date: 2026-12-18
--
-- Covers:
--   1. Portal isolation columns (`beeyield_access`, `shop_access`, `signup_source`)
--      on `public.profiles` + zero-regression backfill for existing BeeYield/admin/
--      legacy users and `beeyield_profiles` parity.
--   2. Anti-tamper BEFORE UPDATE triggers on `public.profiles` and
--      `public.shop_profiles` (`loyalty_points`).
--   3. Restored & hardened `public.handle_new_user()` and display-only
--      `public.handle_user_profile_sync()`.
--   4. `private.has_beeyield_access()` + `public.has_beeyield_access()` helpers
--      enforced across `beeyield_profiles` and BeeYield operational tables
--      (keeping `honey_batches` public SELECT for QR traceability).
--   5. Shop schema alignment (`orders`, `order_items`, `billing_ledger`,
--      `order_tracking`), `public.coupons` (seeded), `public.stripe_webhook_events`,
--      and financial/order RLS lockdown (`orders`, `wallets`, `wallet_transactions`,
--      `subscriptions`, `billing_ledger`).
--   6. Zero Supabase Security Advisor warnings:
--      - `(SELECT ...)` InitPlans (Lint 0003)
--      - Single permissive policy per role & action (Lint 0006)
--      - Fixed `search_path` on all functions (Lint 0011)
--      - Zero `USING (true)`/`WITH CHECK (true)` for anon/authenticated (Lint 0024)
--      - `private` schema SECURITY DEFINER + `public` SECURITY INVOKER (Lint 0028/0029)
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Profiles Portal Isolation Columns & Zero-Regression Backfill
-- ============================================================================

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS email TEXT,
    ADD COLUMN IF NOT EXISTS first_name TEXT,
    ADD COLUMN IF NOT EXISTS last_name TEXT,
    ADD COLUMN IF NOT EXISTS full_name TEXT,
    ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'user',
    ADD COLUMN IF NOT EXISTS phone TEXT,
    ADD COLUMN IF NOT EXISTS avatar_url TEXT,
    ADD COLUMN IF NOT EXISTS country TEXT,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS beeyield_access BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS shop_access BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS signup_source TEXT NOT NULL DEFAULT 'beeyield';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_signup_source_check;
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_signup_source_check
    CHECK (signup_source IN ('beeyield', 'shop', 'ceba', 'legacy'));

CREATE INDEX IF NOT EXISTS idx_profiles_beeyield_access
    ON public.profiles (beeyield_access)
    WHERE beeyield_access = true;

-- Ensure every existing auth.users account has a row in public.profiles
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

-- Zero-regression backfill: preserve BeeYield access for all admins, existing
-- BeeYield profiles/metadata/onboarding users, operational data owners, and
-- ambiguous legacy accounts; mark explicit Shop-only accounts as Shop-only.
DO $$
DECLARE
    has_occupation BOOLEAN;
    has_user_role_type BOOLEAN;
    has_onboarding_completed BOOLEAN;
    has_farm_name BOOLEAN;
    op_tables TEXT[] := ARRAY[
        'farmers',
        'apiaries',
        'hives',
        'harvests',
        'devices',
        'inspections',
        'subscriptions'
    ];
    tbl TEXT;
    col_rec RECORD;
    op_preds TEXT[] := ARRAY[]::TEXT[];
    beeyield_expr TEXT;
    has_beeyield_profiles BOOLEAN := (to_regclass('public.beeyield_profiles') IS NOT NULL);
    has_shop_profiles BOOLEAN := (to_regclass('public.shop_profiles') IS NOT NULL);
    has_ceba_profiles BOOLEAN := (to_regclass('public.ceba_profiles') IS NOT NULL);
    has_admin_users BOOLEAN := (to_regclass('public.admin_users') IS NOT NULL);
    exclusive_shop_expr TEXT;
BEGIN
    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'occupation'
    ) INTO has_occupation;

    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'user_role_type'
    ) INTO has_user_role_type;

    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'onboarding_completed'
    ) INTO has_onboarding_completed;

    SELECT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'farm_name'
    ) INTO has_farm_name;

    -- Admins
    op_preds := array_append(
        op_preds,
        'LOWER(TRIM(COALESCE(p.email, u.email, ''''))) = ''timothynduva349@gmail.com'''
    );
    op_preds := array_append(
        op_preds,
        'LOWER(TRIM(COALESCE(p.role, ''''))) IN (''admin'', ''super_admin'', ''superadmin'')'
    );
    IF has_admin_users THEN
        op_preds := array_append(op_preds, 'EXISTS (SELECT 1 FROM public.admin_users au WHERE au.user_id = p.id)');
    END IF;
    IF has_ceba_profiles THEN
        op_preds := array_append(op_preds, 'EXISTS (SELECT 1 FROM public.ceba_profiles cp WHERE cp.id = p.id)');
    END IF;

    -- Existing BeeYield profile row
    IF has_beeyield_profiles THEN
        op_preds := array_append(op_preds, 'EXISTS (SELECT 1 FROM public.beeyield_profiles bp WHERE bp.id = p.id)');
    END IF;

    -- Metadata signals from auth.users
    op_preds := array_append(op_preds, 'LOWER(COALESCE(u.raw_user_meta_data ->> ''beeyield_active'', '''')) = ''true''');
    op_preds := array_append(op_preds, 'LOWER(COALESCE(u.raw_user_meta_data ->> ''auth_backend'', '''')) = ''beeyield''');
    op_preds := array_append(
        op_preds,
        'LOWER(TRIM(COALESCE(u.raw_user_meta_data ->> ''role'', ''''))) IN (''professional'', ''beekeeper'', ''farmer'', ''apiarist'', ''pollination'')'
    );

    -- Onboarding / farm profile columns
    IF has_occupation THEN
        op_preds := array_append(op_preds, 'p.occupation IS NOT NULL');
    END IF;
    IF has_user_role_type THEN
        op_preds := array_append(op_preds, 'p.user_role_type IS NOT NULL');
    END IF;
    IF has_onboarding_completed THEN
        op_preds := array_append(op_preds, 'p.onboarding_completed IS TRUE');
    END IF;
    IF has_farm_name THEN
        op_preds := array_append(op_preds, 'p.farm_name IS NOT NULL');
    END IF;

    -- Operational table ownership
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
            op_preds := array_append(
                op_preds,
                format('EXISTS (SELECT 1 FROM public.%I t WHERE t.%I::text = p.id::text)', tbl, col_rec.column_name)
            );
        END LOOP;
    END LOOP;

    -- Exclusively in shop_profiles check
    IF has_shop_profiles AND has_beeyield_profiles THEN
        exclusive_shop_expr := '(EXISTS (SELECT 1 FROM public.shop_profiles sp WHERE sp.id = p.id) AND NOT EXISTS (SELECT 1 FROM public.beeyield_profiles bp2 WHERE bp2.id = p.id))';
    ELSIF has_shop_profiles THEN
        exclusive_shop_expr := 'EXISTS (SELECT 1 FROM public.shop_profiles sp WHERE sp.id = p.id)';
    ELSE
        exclusive_shop_expr := 'FALSE';
    END IF;

    -- Legacy ambiguous accounts
    op_preds := array_append(
        op_preds,
        format(
            '(NULLIF(BTRIM(COALESCE(u.raw_user_meta_data ->> ''auth_backend'', '''')), '''') IS NULL ' ||
            'AND LOWER(COALESCE(u.raw_user_meta_data ->> ''shop_active'', '''')) <> ''true'' ' ||
            'AND LOWER(TRIM(COALESCE(p.role, ''''))) NOT IN (''customer'', ''wholesale'') ' ||
            'AND LOWER(TRIM(COALESCE(u.raw_user_meta_data ->> ''role'', ''''))) NOT IN (''customer'', ''wholesale'') ' ||
            'AND NOT (%s))',
            exclusive_shop_expr
        )
    );

    beeyield_expr := array_to_string(op_preds, ' OR ');

    -- Apply backfill to public.profiles
    EXECUTE format(
        'UPDATE public.profiles p ' ||
        'SET beeyield_access = CASE WHEN (%s) THEN TRUE ELSE FALSE END, ' ||
        '    shop_access = TRUE, ' ||
        '    signup_source = CASE ' ||
        '        WHEN (%s) THEN ' ||
        '            CASE ' ||
        '                WHEN LOWER(COALESCE(u.raw_user_meta_data ->> ''auth_backend'', '''')) = ''ceba'' THEN ''ceba'' ' ||
        '                WHEN NULLIF(BTRIM(COALESCE(u.raw_user_meta_data ->> ''auth_backend'', '''')), '''') IS NULL ' ||
        '                     AND LOWER(COALESCE(u.raw_user_meta_data ->> ''beeyield_active'', '''')) <> ''true'' THEN ''legacy'' ' ||
        '                ELSE ''beeyield'' ' ||
        '            END ' ||
        '        ELSE ''shop'' ' ||
        '    END ' ||
        'FROM auth.users u ' ||
        'WHERE u.id = p.id;',
        beeyield_expr,
        beeyield_expr
    );

    -- Ensure all backfilled beeyield_access = true users have a public.beeyield_profiles row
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
END $$;


-- ============================================================================
-- 2. Private & Public `has_beeyield_access()` Helpers
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.has_beeyield_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = private, public, auth, pg_temp
AS $$
  SELECT
    private.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE id = (SELECT auth.uid())
        AND beeyield_access = true
    );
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

REVOKE ALL ON FUNCTION private.has_beeyield_access() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_beeyield_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_beeyield_access() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_beeyield_access() TO authenticated, service_role;


-- ============================================================================
-- 3. Anti-Tamper Triggers (`public.profiles` & `public.shop_profiles`)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_tamper()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = private, public, pg_temp
AS $$
BEGIN
    IF COALESCE(NULLIF(current_setting('role', true), ''), current_user) NOT IN ('service_role', 'postgres', 'supabase_admin', 'supabase_auth_admin')
       AND current_user NOT IN ('service_role', 'postgres', 'supabase_admin', 'supabase_auth_admin')
       AND NOT COALESCE(private.is_admin(), FALSE)
    THEN
        IF NEW.beeyield_access IS DISTINCT FROM OLD.beeyield_access
           OR NEW.signup_source IS DISTINCT FROM OLD.signup_source
           OR (to_jsonb(NEW) ->> 'role') IS DISTINCT FROM (to_jsonb(OLD) ->> 'role')
           OR (to_jsonb(NEW) ->> 'is_admin') IS DISTINCT FROM (to_jsonb(OLD) ->> 'is_admin')
        THEN
            RAISE EXCEPTION 'Forbidden: cannot modify protected profile fields'
                USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_profile_privilege_tamper() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_profile_privilege_tamper() TO service_role;

DROP TRIGGER IF EXISTS trg_profiles_anti_tamper ON public.profiles;
CREATE TRIGGER trg_profiles_anti_tamper
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_profile_privilege_tamper();

CREATE OR REPLACE FUNCTION public.prevent_shop_profile_loyalty_tamper()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = private, public, pg_temp
AS $$
BEGIN
    IF COALESCE(NULLIF(current_setting('role', true), ''), current_user) NOT IN ('service_role', 'postgres', 'supabase_admin', 'supabase_auth_admin')
       AND current_user NOT IN ('service_role', 'postgres', 'supabase_admin', 'supabase_auth_admin')
       AND NOT COALESCE(private.is_admin(), FALSE)
    THEN
        IF NEW.loyalty_points IS DISTINCT FROM OLD.loyalty_points THEN
            RAISE EXCEPTION 'Forbidden: loyalty_points cannot be modified by client'
                USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_shop_profile_loyalty_tamper() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prevent_shop_profile_loyalty_tamper() TO service_role;

DO $$
BEGIN
    IF to_regclass('public.shop_profiles') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS trg_shop_profiles_loyalty_anti_tamper ON public.shop_profiles;
        CREATE TRIGGER trg_shop_profiles_loyalty_anti_tamper
            BEFORE UPDATE ON public.shop_profiles
            FOR EACH ROW
            EXECUTE FUNCTION public.prevent_shop_profile_loyalty_tamper();
    END IF;
END $$;


-- ============================================================================
-- 4. Restore & Harden `handle_new_user()` and `handle_user_profile_sync()`
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
    meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
    v_auth_backend TEXT := LOWER(TRIM(COALESCE(meta ->> 'auth_backend', meta ->> 'platform', '')));
    v_shop_active TEXT := LOWER(TRIM(COALESCE(meta ->> 'shop_active', '')));
    v_beeyield_active TEXT := LOWER(TRIM(COALESCE(meta ->> 'beeyield_active', '')));
    v_meta_role TEXT := LOWER(TRIM(COALESCE(meta ->> 'role', '')));
    v_is_sole_admin BOOLEAN := (LOWER(TRIM(COALESCE(NEW.email, ''))) = 'timothynduva349@gmail.com');
    v_is_beeyield BOOLEAN;
    v_is_shop BOOLEAN;
    v_signup_source TEXT;
    v_resolved_role TEXT;
    v_first_name TEXT := NULLIF(BTRIM(COALESCE(meta ->> 'first_name', meta ->> 'given_name', '')), '');
    v_last_name TEXT := NULLIF(BTRIM(COALESCE(meta ->> 'last_name', meta ->> 'family_name', '')), '');
    v_full_name TEXT := NULLIF(BTRIM(COALESCE(meta ->> 'full_name', meta ->> 'name', CONCAT_WS(' ', v_first_name, v_last_name))), '');
    v_phone TEXT := NULLIF(BTRIM(COALESCE(meta ->> 'phone', NEW.phone, '')), '');
    v_avatar_url TEXT := NULLIF(BTRIM(COALESCE(meta ->> 'avatar_url', meta ->> 'picture', '')), '');
    v_country TEXT := NULLIF(BTRIM(COALESCE(meta ->> 'country', '')), '');
    v_email TEXT := COALESCE(NULLIF(BTRIM(NEW.email), ''), NEW.id::text || '@beeyield.local');
BEGIN
    -- Explicit routing:
    -- 1. BeeYield signups: auth_backend='beeyield' OR beeyield_active='true' OR sole admin
    -- 2. Shop signups: auth_backend='shop' OR (shop_active='true' AND beeyield_active <> 'true') OR role IN ('customer','wholesale')
    v_is_beeyield := v_is_sole_admin OR v_auth_backend = 'beeyield' OR v_beeyield_active = 'true';
    v_is_shop := (NOT v_is_beeyield) AND (
        v_auth_backend = 'shop'
        OR (v_shop_active = 'true' AND v_beeyield_active IS DISTINCT FROM 'true')
        OR v_meta_role IN ('customer', 'wholesale')
    );

    v_signup_source := CASE
        WHEN v_is_sole_admin AND v_auth_backend = 'ceba' THEN 'ceba'
        WHEN v_is_beeyield THEN 'beeyield'
        WHEN v_is_shop THEN 'shop'
        WHEN v_auth_backend = 'ceba' THEN 'ceba'
        ELSE 'shop'
    END;

    -- Never allow client-supplied role='admin'/'super_admin' unless sole admin email
    v_resolved_role := CASE
        WHEN v_is_sole_admin THEN 'admin'
        WHEN v_is_beeyield THEN
            CASE
                WHEN v_meta_role IN ('professional', 'beekeeper', 'farmer', 'apiarist', 'pollination') THEN v_meta_role
                ELSE 'professional'
            END
        WHEN v_is_shop THEN
            CASE
                WHEN v_meta_role = 'wholesale' THEN 'wholesale'
                ELSE 'customer'
            END
        ELSE 'user'
    END;

    INSERT INTO public.profiles (
        id,
        email,
        first_name,
        last_name,
        full_name,
        phone,
        avatar_url,
        country,
        role,
        beeyield_access,
        shop_access,
        signup_source,
        updated_at
    )
    VALUES (
        NEW.id,
        NEW.email,
        v_first_name,
        v_last_name,
        v_full_name,
        v_phone,
        v_avatar_url,
        v_country,
        v_resolved_role,
        v_is_beeyield,
        TRUE,
        v_signup_source,
        NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
        email = COALESCE(EXCLUDED.email, public.profiles.email),
        first_name = COALESCE(public.profiles.first_name, EXCLUDED.first_name),
        last_name = COALESCE(public.profiles.last_name, EXCLUDED.last_name),
        full_name = COALESCE(public.profiles.full_name, EXCLUDED.full_name),
        phone = COALESCE(public.profiles.phone, EXCLUDED.phone),
        avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url),
        country = COALESCE(public.profiles.country, EXCLUDED.country),
        beeyield_access = (public.profiles.beeyield_access OR EXCLUDED.beeyield_access),
        shop_access = TRUE,
        updated_at = NOW();

    IF (v_is_beeyield OR v_is_sole_admin) AND to_regclass('public.beeyield_profiles') IS NOT NULL THEN
        BEGIN
            INSERT INTO public.beeyield_profiles (
                id,
                email,
                first_name,
                last_name,
                is_professional,
                updated_at
            )
            VALUES (
                NEW.id,
                v_email,
                v_first_name,
                v_last_name,
                TRUE,
                NOW()
            )
            ON CONFLICT (id) DO UPDATE SET
                email = COALESCE(EXCLUDED.email, public.beeyield_profiles.email),
                first_name = COALESCE(public.beeyield_profiles.first_name, EXCLUDED.first_name),
                last_name = COALESCE(public.beeyield_profiles.last_name, EXCLUDED.last_name),
                is_professional = TRUE,
                updated_at = NOW();
        EXCEPTION
            WHEN OTHERS THEN
                RAISE WARNING 'handle_new_user beeyield_profiles sync skipped for %: % (%)', NEW.id, SQLERRM, SQLSTATE;
        END;
    END IF;

    IF (v_is_shop OR v_is_sole_admin) AND to_regclass('public.shop_profiles') IS NOT NULL THEN
        BEGIN
            INSERT INTO public.shop_profiles (
                id,
                email,
                first_name,
                last_name,
                phone,
                updated_at
            )
            VALUES (
                NEW.id,
                v_email,
                v_first_name,
                v_last_name,
                v_phone,
                NOW()
            )
            ON CONFLICT (id) DO UPDATE SET
                email = COALESCE(EXCLUDED.email, public.shop_profiles.email),
                first_name = COALESCE(public.shop_profiles.first_name, EXCLUDED.first_name),
                last_name = COALESCE(public.shop_profiles.last_name, EXCLUDED.last_name),
                phone = COALESCE(public.shop_profiles.phone, EXCLUDED.phone),
                updated_at = NOW();
        EXCEPTION
            WHEN OTHERS THEN
                RAISE WARNING 'handle_new_user shop_profiles sync skipped for %: % (%)', NEW.id, SQLERRM, SQLSTATE;
        END;
    END IF;

    RETURN NEW;
EXCEPTION
    WHEN OTHERS THEN
        RAISE WARNING 'handle_new_user failed for user %: % (%)', NEW.id, SQLERRM, SQLSTATE;
        RETURN NEW;
END;
$$;

-- Hardened profile sync on auth.users UPDATE:
-- NEVER grants beeyield_access, NEVER modifies role/is_admin/signup_source,
-- and NEVER inserts into beeyield_profiles from client-editable raw_user_meta_data.
CREATE OR REPLACE FUNCTION public.handle_user_profile_sync()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
    meta JSONB := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
    v_first_name TEXT := NULLIF(BTRIM(COALESCE(meta ->> 'first_name', meta ->> 'given_name', '')), '');
    v_last_name TEXT := NULLIF(BTRIM(COALESCE(meta ->> 'last_name', meta ->> 'family_name', '')), '');
    v_full_name TEXT := NULLIF(BTRIM(COALESCE(meta ->> 'full_name', meta ->> 'name', CONCAT_WS(' ', v_first_name, v_last_name))), '');
    v_phone TEXT := NULLIF(BTRIM(COALESCE(meta ->> 'phone', NEW.phone, '')), '');
    v_avatar_url TEXT := NULLIF(BTRIM(COALESCE(meta ->> 'avatar_url', meta ->> 'picture', '')), '');
BEGIN
    IF NEW.email IS NOT DISTINCT FROM OLD.email
       AND NEW.raw_user_meta_data IS NOT DISTINCT FROM OLD.raw_user_meta_data THEN
        RETURN NEW;
    END IF;

    UPDATE public.profiles
    SET
        email = COALESCE(NEW.email, email),
        first_name = COALESCE(v_first_name, first_name),
        last_name = COALESCE(v_last_name, last_name),
        full_name = COALESCE(v_full_name, full_name),
        phone = COALESCE(v_phone, phone),
        avatar_url = COALESCE(v_avatar_url, avatar_url),
        updated_at = NOW()
    WHERE id = NEW.id;

    -- Display-only updates on existing platform profiles (never INSERT)
    IF to_regclass('public.shop_profiles') IS NOT NULL THEN
        UPDATE public.shop_profiles
        SET
            email = COALESCE(NEW.email, email),
            first_name = COALESCE(v_first_name, first_name),
            last_name = COALESCE(v_last_name, last_name),
            phone = COALESCE(v_phone, phone),
            updated_at = NOW()
        WHERE id = NEW.id;
    END IF;

    IF to_regclass('public.beeyield_profiles') IS NOT NULL THEN
        UPDATE public.beeyield_profiles
        SET
            email = COALESCE(NEW.email, email),
            first_name = COALESCE(v_first_name, first_name),
            last_name = COALESCE(v_last_name, last_name),
            updated_at = NOW()
        WHERE id = NEW.id;
    END IF;

    RETURN NEW;
EXCEPTION
    WHEN OTHERS THEN
        RAISE WARNING 'handle_user_profile_sync failed for user %: % (%)', NEW.id, SQLERRM, SQLSTATE;
        RETURN NEW;
END;
$$;

-- Neutralize legacy _sync_auth_user_profile if present so it cannot be abused
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname = '_sync_auth_user_profile'
    ) THEN
        EXECUTE 'REVOKE ALL ON FUNCTION public._sync_auth_user_profile(auth.users) FROM PUBLIC, anon, authenticated';
        EXECUTE 'ALTER FUNCTION public._sync_auth_user_profile(auth.users) SET search_path = public, auth, pg_temp';
    END IF;
END $$;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;

REVOKE ALL ON FUNCTION public.handle_user_profile_sync() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_user_profile_sync() TO service_role;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
    AFTER UPDATE ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_user_profile_sync();


-- ============================================================================
-- 5. Enforce `has_beeyield_access()` on `beeyield_profiles` & Operational Tables
-- ============================================================================

DO $$
DECLARE
    pol RECORD;
BEGIN
    IF to_regclass('public.beeyield_profiles') IS NOT NULL THEN
        FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'beeyield_profiles' LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.beeyield_profiles;', pol.policyname);
        END LOOP;
        ALTER TABLE public.beeyield_profiles ENABLE ROW LEVEL SECURITY;

        CREATE POLICY "beeyield_profiles_select_own_or_admin" ON public.beeyield_profiles
            FOR SELECT TO authenticated
            USING (id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

        CREATE POLICY "beeyield_profiles_insert_own_or_admin" ON public.beeyield_profiles
            FOR INSERT TO authenticated
            WITH CHECK (
                (SELECT public.is_admin())
                OR (id = (SELECT auth.uid()) AND (SELECT public.has_beeyield_access()))
            );

        CREATE POLICY "beeyield_profiles_update_own_or_admin" ON public.beeyield_profiles
            FOR UPDATE TO authenticated
            USING (
                (SELECT public.is_admin())
                OR (id = (SELECT auth.uid()) AND (SELECT public.has_beeyield_access()))
            )
            WITH CHECK (
                (SELECT public.is_admin())
                OR (id = (SELECT auth.uid()) AND (SELECT public.has_beeyield_access()))
            );

        CREATE POLICY "beeyield_profiles_admin_delete" ON public.beeyield_profiles
            FOR DELETE TO authenticated
            USING ((SELECT public.is_admin()));
    END IF;
END $$;

-- Core & Extended BeeYield Operational Tables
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
    beeyield_tables TEXT[] := ARRAY[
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
        'user_hourly_datapoints',
        'user_hourly_hive_datapoints',
        'whatsapp_channels',
        'ceba_memories',
        'ceba_recipes'
    ];
    is_forced_rls BOOLEAN;
BEGIN
    FOREACH tbl IN ARRAY beeyield_tables LOOP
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
            scoped_expr := '(SELECT public.is_admin())';
        ELSE
            scoped_expr := format(
                '(SELECT public.is_admin()) OR ((SELECT public.has_beeyield_access()) AND (%s))',
                owner_only_expr
            );
        END IF;

        -- honey_batches stays publicly readable for QR traceability; writes require BeeYield access or admin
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


-- ============================================================================
-- 6. Shop Schema Alignment, Coupons, Stripe Webhook Ledger & RLS Lockdown
-- ============================================================================

-- 6.1 Missing columns on Shop tables
ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS delivery_method TEXT DEFAULT 'delivery',
    ADD COLUMN IF NOT EXISTS mpesa_code TEXT,
    ADD COLUMN IF NOT EXISTS payment_intent_id TEXT,
    ADD COLUMN IF NOT EXISTS shipping_cost_kes NUMERIC DEFAULT 0,
    ADD COLUMN IF NOT EXISTS tax_kes NUMERIC DEFAULT 0,
    ADD COLUMN IF NOT EXISTS discount_kes NUMERIC DEFAULT 0,
    ADD COLUMN IF NOT EXISTS coupon_code TEXT;

ALTER TABLE public.order_items
    ADD COLUMN IF NOT EXISTS unit_price NUMERIC,
    ADD COLUMN IF NOT EXISTS total_price NUMERIC,
    ADD COLUMN IF NOT EXISTS product_name TEXT,
    ADD COLUMN IF NOT EXISTS variant_label TEXT;

ALTER TABLE public.billing_ledger
    ADD COLUMN IF NOT EXISTS checkout_request_id TEXT;

ALTER TABLE public.order_tracking
    ADD COLUMN IF NOT EXISTS events JSONB DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now(),
    ADD COLUMN IF NOT EXISTS estimated_delivery_text TEXT;

-- 6.2 Public Coupons table + canonical seed
CREATE TABLE IF NOT EXISTS public.coupons (
    code TEXT PRIMARY KEY,
    discount_percent NUMERIC NOT NULL,
    min_order_kes NUMERIC NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'coupons' LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.coupons;', pol.policyname);
    END LOOP;
END $$;

CREATE POLICY "coupons_anon_select_active" ON public.coupons
    FOR SELECT TO anon
    USING (is_active = true AND (expires_at IS NULL OR expires_at > now()));

CREATE POLICY "coupons_auth_select_active_or_admin" ON public.coupons
    FOR SELECT TO authenticated
    USING ((is_active = true AND (expires_at IS NULL OR expires_at > now())) OR (SELECT public.is_admin()));

CREATE POLICY "coupons_admin_insert" ON public.coupons
    FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "coupons_admin_update" ON public.coupons
    FOR UPDATE TO authenticated
    USING ((SELECT public.is_admin()))
    WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "coupons_admin_delete" ON public.coupons
    FOR DELETE TO authenticated
    USING ((SELECT public.is_admin()));

INSERT INTO public.coupons (code, discount_percent, min_order_kes, is_active)
VALUES
    ('HONEY20', 20, 0, true),
    ('BEE10', 10, 0, true),
    ('KIBWEZI15', 15, 0, true),
    ('WELCOME10', 10, 1500, true),
    ('HONEY15', 15, 3000, true),
    ('BEEYIELD5', 5, 0, true)
ON CONFLICT (code) DO NOTHING;

-- 6.3 Stripe Webhook Idempotency Ledger (admin/service_role only)
CREATE TABLE IF NOT EXISTS public.stripe_webhook_events (
    event_id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    order_id UUID,
    processed_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.stripe_webhook_events ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
    pol RECORD;
BEGIN
    FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'stripe_webhook_events' LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.stripe_webhook_events;', pol.policyname);
    END LOOP;
END $$;

CREATE POLICY "stripe_webhook_events_admin_all" ON public.stripe_webhook_events
    FOR ALL TO authenticated
    USING ((SELECT public.is_admin()))
    WITH CHECK ((SELECT public.is_admin()));

CREATE POLICY "stripe_webhook_events_service_all" ON public.stripe_webhook_events
    FOR ALL TO service_role
    USING (true)
    WITH CHECK (true);

-- 6.4 Lock down `public.orders` (no customer UPDATE or DELETE; pending-only safe INSERT)
DO $$
DECLARE
    pol RECORD;
BEGIN
    IF to_regclass('public.orders') IS NOT NULL THEN
        FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'orders' LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.orders;', pol.policyname);
        END LOOP;
        ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

        CREATE POLICY "orders_select_own_or_admin" ON public.orders
            FOR SELECT TO authenticated
            USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

        CREATE POLICY "orders_anon_insert" ON public.orders
            FOR INSERT TO anon
            WITH CHECK (
                user_id IS NULL
                AND payment_status = 'pending'
                AND status = 'pending'
                AND total_kes > 0
            );

        CREATE POLICY "orders_auth_insert" ON public.orders
            FOR INSERT TO authenticated
            WITH CHECK (
                (SELECT public.is_admin())
                OR (
                    (user_id IS NULL OR user_id = (SELECT auth.uid()))
                    AND payment_status = 'pending'
                    AND status = 'pending'
                    AND total_kes > 0
                )
            );

        CREATE POLICY "orders_admin_update" ON public.orders
            FOR UPDATE TO authenticated
            USING ((SELECT public.is_admin()))
            WITH CHECK ((SELECT public.is_admin()));

        CREATE POLICY "orders_admin_delete" ON public.orders
            FOR DELETE TO authenticated
            USING ((SELECT public.is_admin()));
    END IF;
END $$;

-- 6.5 Lock down financial tables (`wallets`, `wallet_transactions`, `subscriptions`, `billing_ledger`)
--     Authenticated users may only SELECT their own rows; only admin / service_role may write.
DO $$
DECLARE
    pol RECORD;
    tbl TEXT;
    col_type TEXT;
    select_expr TEXT;
    financial_tables TEXT[] := ARRAY[
        'wallets',
        'wallet_transactions',
        'subscriptions',
        'billing_ledger'
    ];
BEGIN
    FOREACH tbl IN ARRAY financial_tables LOOP
        IF to_regclass(format('public.%I', tbl)) IS NULL THEN
            CONTINUE;
        END IF;

        FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl LOOP
            EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', pol.policyname, tbl);
        END LOOP;
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

        SELECT data_type INTO col_type
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'user_id';

        IF col_type = 'uuid' THEN
            select_expr := 'user_id = (SELECT auth.uid()) OR (SELECT public.is_admin())';
        ELSIF col_type IS NOT NULL THEN
            select_expr := 'user_id::text = ((SELECT auth.uid())::text) OR (SELECT public.is_admin())';
        ELSE
            select_expr := '(SELECT public.is_admin())';
        END IF;

        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s);',
            tbl || '_select_own_or_admin', tbl, select_expr
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin()));',
            tbl || '_admin_insert', tbl
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((SELECT public.is_admin())) WITH CHECK ((SELECT public.is_admin()));',
            tbl || '_admin_update', tbl
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((SELECT public.is_admin()));',
            tbl || '_admin_delete', tbl
        );
    END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
