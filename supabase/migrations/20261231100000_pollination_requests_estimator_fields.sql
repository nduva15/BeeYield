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
