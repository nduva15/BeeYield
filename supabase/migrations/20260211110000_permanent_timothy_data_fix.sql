-- Schema compatibility migration and yearly_harvest_summary view (hardcoded user data removed).

BEGIN;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'harvests') THEN
        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'weight_kg')
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'quantity_kg') THEN
            ALTER TABLE public.harvests RENAME COLUMN weight_kg TO quantity_kg;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'quantity_kg') THEN
            ALTER TABLE public.harvests ADD COLUMN quantity_kg NUMERIC;
        END IF;

        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'date')
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'harvest_date') THEN
            ALTER TABLE public.harvests RENAME COLUMN "date" TO harvest_date;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'harvest_date') THEN
            ALTER TABLE public.harvests ADD COLUMN harvest_date DATE;
        END IF;

        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'moisture_content')
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'moisture_content_percent') THEN
            ALTER TABLE public.harvests RENAME COLUMN moisture_content TO moisture_content_percent;
        END IF;

        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'floral_source')
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'nectar_source') THEN
            ALTER TABLE public.harvests RENAME COLUMN floral_source TO nectar_source;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'apiary_id') THEN
            ALTER TABLE public.harvests ADD COLUMN apiary_id UUID REFERENCES public.apiaries(id);
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'nectar_source') THEN
            ALTER TABLE public.harvests ADD COLUMN nectar_source TEXT;
        END IF;
    END IF;
END $$;

DROP VIEW IF EXISTS public.yearly_harvest_summary CASCADE;
CREATE OR REPLACE VIEW public.yearly_harvest_summary AS
SELECT
  user_id,
  EXTRACT(YEAR FROM harvest_date)::INTEGER AS harvest_year,
  SUM(quantity_kg) AS total_kg,
  COUNT(id) AS harvest_count
FROM public.harvests
GROUP BY user_id, harvest_year
ORDER BY harvest_year DESC;

GRANT SELECT ON public.yearly_harvest_summary TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
