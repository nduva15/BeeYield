-- Drop the retired Florage Database (`public.florage_plants`) table and policies.
-- Honey harvest `florage_type` traceability columns on `public.harvests` / batches are preserved.

DO $$
BEGIN
  IF to_regclass('public.florage_plants') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Allow all access to florage plants" ON public.florage_plants;
    DROP POLICY IF EXISTS florage_plants_public_access ON public.florage_plants;
  END IF;
END
$$;

DROP INDEX IF EXISTS public.idx_florage_plants_device;
DROP TABLE IF EXISTS public.florage_plants CASCADE;
