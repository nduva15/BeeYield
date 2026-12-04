-- Migration: Ensure quantity_kg / weight_kg and harvest_date / date columns stay in sync.
-- Hardcoded per-user 843kg harvest normalization and batch purge removed.

BEGIN;

ALTER TABLE public.harvests ADD COLUMN IF NOT EXISTS quantity_kg NUMERIC;
ALTER TABLE public.harvests ADD COLUMN IF NOT EXISTS weight_kg NUMERIC;
ALTER TABLE public.harvests ADD COLUMN IF NOT EXISTS harvest_date DATE;
ALTER TABLE public.harvests ADD COLUMN IF NOT EXISTS date DATE;

UPDATE public.harvests
SET
    quantity_kg  = COALESCE(quantity_kg, weight_kg, 0),
    weight_kg    = COALESCE(weight_kg, quantity_kg, 0),
    harvest_date = COALESCE(harvest_date, date, created_at::date, CURRENT_DATE),
    date         = COALESCE(date, harvest_date, created_at::date, CURRENT_DATE)
WHERE quantity_kg IS NULL
   OR weight_kg IS NULL
   OR harvest_date IS NULL
   OR date IS NULL;

CREATE OR REPLACE FUNCTION public.sync_harvest_columns_trg()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.quantity_kg IS NOT NULL AND NEW.weight_kg IS NULL THEN
        NEW.weight_kg := NEW.quantity_kg;
    ELSIF NEW.weight_kg IS NOT NULL AND NEW.quantity_kg IS NULL THEN
        NEW.quantity_kg := NEW.weight_kg;
    ELSIF NEW.quantity_kg IS NOT NULL AND NEW.weight_kg IS NOT NULL AND NEW.quantity_kg <> NEW.weight_kg THEN
        NEW.weight_kg := NEW.quantity_kg;
    END IF;

    IF NEW.harvest_date IS NOT NULL AND NEW.date IS NULL THEN
        NEW.date := NEW.harvest_date;
    ELSIF NEW.date IS NOT NULL AND NEW.harvest_date IS NULL THEN
        NEW.harvest_date := NEW.date;
    ELSIF NEW.harvest_date IS NOT NULL AND NEW.date IS NOT NULL AND NEW.harvest_date <> NEW.date THEN
        NEW.date := NEW.harvest_date;
    END IF;

    IF NEW.harvest_date IS NULL THEN
        NEW.harvest_date := CURRENT_DATE;
        NEW.date := CURRENT_DATE;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_harvest_columns ON public.harvests;
CREATE TRIGGER trg_sync_harvest_columns
BEFORE INSERT OR UPDATE ON public.harvests
FOR EACH ROW
EXECUTE FUNCTION public.sync_harvest_columns_trg();

NOTIFY pgrst, 'reload schema';

COMMIT;
