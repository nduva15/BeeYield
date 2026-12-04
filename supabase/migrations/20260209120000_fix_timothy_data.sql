-- Schema compatibility migration for public.harvests (hardcoded user seed data removed).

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

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'apiary_id') THEN
            ALTER TABLE public.harvests ADD COLUMN apiary_id UUID REFERENCES public.apiaries(id);
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'batch_code') THEN
            ALTER TABLE public.harvests ADD COLUMN batch_code TEXT;
        END IF;

        IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'date')
           AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'harvest_date') THEN
            ALTER TABLE public.harvests RENAME COLUMN "date" TO harvest_date;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'harvest_date') THEN
            ALTER TABLE public.harvests ADD COLUMN harvest_date DATE;
        END IF;
    END IF;
END $$;

COMMIT;
