-- PRD #2: 2-Step Guided Orchard Bloom Plan & Quote Estimator schema upgrade
-- Allows phone-only Kenyan grower submissions (nullable email & farm_name) and
-- stores structured Frames-Per-Acre estimator metadata alongside quote reference IDs.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'pollination_requests' AND column_name = 'email'
  ) THEN
    ALTER TABLE public.pollination_requests ALTER COLUMN email DROP NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'pollination_requests' AND column_name = 'farm_name'
  ) THEN
    ALTER TABLE public.pollination_requests ALTER COLUMN farm_name DROP NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'pollination_requests' AND column_name = 'preferred_start_date'
  ) THEN
    ALTER TABLE public.pollination_requests ALTER COLUMN preferred_start_date DROP NOT NULL;
  END IF;
END $$;

ALTER TABLE public.pollination_requests
  ADD COLUMN IF NOT EXISTS quote_reference TEXT,
  ADD COLUMN IF NOT EXISTS county TEXT,
  ADD COLUMN IF NOT EXISTS target_fpa INTEGER,
  ADD COLUMN IF NOT EXISTS hives_requested TEXT,
  ADD COLUMN IF NOT EXISTS monitoring_tier TEXT DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS pool_neighbours BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS bloom_window TEXT;

CREATE INDEX IF NOT EXISTS idx_pollination_requests_quote_ref
  ON public.pollination_requests (quote_reference)
  WHERE quote_reference IS NOT NULL;

-- Align public INSERT RLS policy with phone-only Kenyan grower submissions while
-- preserving Supabase Security Advisor Lint 0024 (non-trivial domain predicates).
DO $$
DECLARE
  pol RECORD;
  checks text[] := ARRAY[
    '((length(trim(COALESCE(phone, ''''))) >= 7) OR (length(trim(COALESCE(email, ''''))) >= 3 AND position(''@'' IN COALESCE(email, '''')) > 1))',
    '(email IS NULL OR trim(email) = '''' OR (length(trim(email)) >= 3 AND position(''@'' IN email) > 1))'
  ];
  col_type text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'pollination_requests'
  ) THEN
    FOR pol IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'pollination_requests'
        AND cmd = 'INSERT'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.pollination_requests;', pol.policyname);
    END LOOP;

    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'pollination_requests' AND column_name = 'acres') THEN
      checks := array_append(checks, '(acres IS NULL OR acres > 0)');
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'pollination_requests' AND column_name = 'status') THEN
      checks := array_append(checks, '(status IS NULL OR status IN (''pending'', ''new''))');
    END IF;
    SELECT data_type INTO col_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'pollination_requests' AND column_name = 'user_id';
    IF col_type = 'uuid' THEN
      checks := array_append(checks, '(user_id IS NULL OR user_id = (SELECT auth.uid()))');
    ELSIF col_type IS NOT NULL THEN
      checks := array_append(checks, '(user_id IS NULL OR user_id::text = ((SELECT auth.uid())::text))');
    END IF;

    EXECUTE format(
      'CREATE POLICY pollination_requests_public_insert ON public.pollination_requests FOR INSERT TO anon, authenticated WITH CHECK (%s);',
      array_to_string(checks, ' AND ')
    );
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
