-- ============================================================================
-- Strict Per-User RLS Isolation Across All BeeYield Dashboard Tables
-- ============================================================================
-- Ensures every authenticated user can ONLY read, insert, update, and delete
-- rows where `user_id = (SELECT auth.uid())`.
-- Drops any overly permissive policies (e.g., USING (true)) on user-owned tables.
-- Safe & idempotent: skips tables that don't exist or don't have a `user_id` column.
-- Run this in Supabase SQL Editor on your BeeYield project (ezfccfypwmuvbpujkqrg).

DO $$
DECLARE
    tbl TEXT;
    pol RECORD;
    target_tables TEXT[] := ARRAY[
        'apiaries',
        'hives',
        'harvests',
        'inspections',
        'notes',
        'tasks',
        'support_tickets',
        'requests',
        'sound_analyses',
        'generated_reports',
        'iot_devices',
        'sensor_readings',
        'feeding_logs',
        'treatments',
        'honey_batches'
    ];
BEGIN
    FOREACH tbl IN ARRAY target_tables LOOP
        -- Only apply if table exists in public schema AND has a user_id column
        IF EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = tbl
              AND column_name = 'user_id'
        ) THEN
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
            EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);

            -- Drop ALL existing policies on this table to eliminate permissive/stale leaks
            FOR pol IN
                SELECT policyname
                FROM pg_policies
                WHERE schemaname = 'public' AND tablename = tbl
            LOOP
                EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
            END LOOP;

            -- Strict owner-only policy for authenticated users
            EXECUTE format(
                'CREATE POLICY %I ON public.%I FOR ALL TO authenticated '
                'USING ((SELECT auth.uid()) = user_id) '
                'WITH CHECK ((SELECT auth.uid()) = user_id)',
                tbl || '_strict_owner_only',
                tbl
            );

            -- Allow backend service_role full access for server-side jobs
            EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', tbl);
            EXECUTE format('GRANT ALL ON public.%I TO service_role', tbl);

            RAISE NOTICE 'Applied strict per-user RLS on public.%', tbl;
        END IF;
    END LOOP;

    -- Scope hive_code uniqueness PER USER instead of globally across all users
    -- so two different beekeepers can both have a "HIVE-001".
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'hives'
          AND column_name = 'hive_code'
    ) THEN
        ALTER TABLE public.hives DROP CONSTRAINT IF EXISTS hives_hive_code_key;
        DROP INDEX IF EXISTS public.hives_hive_code_key;
        CREATE UNIQUE INDEX IF NOT EXISTS hives_user_hive_code_uidx
            ON public.hives (user_id, hive_code);
        RAISE NOTICE 'Scoped hives.hive_code uniqueness to (user_id, hive_code)';
    END IF;
END $$;
