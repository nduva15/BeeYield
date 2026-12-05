-- =================================================================
-- HARVESTS SCHEMA & PER-USER RLS (hardcoded user seed data removed)
-- =================================================================

ALTER TABLE IF EXISTS public.harvests ADD COLUMN IF NOT EXISTS apiary_id UUID REFERENCES public.apiaries(id) ON DELETE CASCADE;
ALTER TABLE IF EXISTS public.harvests ADD COLUMN IF NOT EXISTS quantity_kg NUMERIC;
ALTER TABLE IF EXISTS public.harvests ADD COLUMN IF NOT EXISTS harvest_date DATE;
ALTER TABLE IF EXISTS public.harvests ADD COLUMN IF NOT EXISTS quantity_left_for_bees_kg DECIMAL(10, 2) DEFAULT 0;
ALTER TABLE IF EXISTS public.harvests ADD COLUMN IF NOT EXISTS batch_code TEXT;
ALTER TABLE IF EXISTS public.harvests ADD COLUMN IF NOT EXISTS honey_type TEXT DEFAULT 'Polyfloral';
ALTER TABLE IF EXISTS public.harvests ADD COLUMN IF NOT EXISTS color_grade TEXT DEFAULT 'Light Amber';
ALTER TABLE IF EXISTS public.harvests ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT FALSE;
ALTER TABLE IF EXISTS public.harvests ADD COLUMN IF NOT EXISTS notes TEXT;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'date')
       AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'harvest_date') THEN
        ALTER TABLE public.harvests RENAME COLUMN "date" TO harvest_date;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'weight_kg')
       AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'quantity_kg') THEN
        ALTER TABLE public.harvests RENAME COLUMN weight_kg TO quantity_kg;
    END IF;
END $$;

NOTIFY pgrst, 'reload schema';

ALTER TABLE public.harvests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users see own harvests" ON public.harvests;
CREATE POLICY "Users see own harvests" ON public.harvests
FOR SELECT TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own harvests" ON public.harvests;
CREATE POLICY "Users insert own harvests" ON public.harvests
FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own harvests" ON public.harvests;
CREATE POLICY "Users update own harvests" ON public.harvests
FOR UPDATE TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own harvests" ON public.harvests;
CREATE POLICY "Users delete own harvests" ON public.harvests
FOR DELETE TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role full access harvests" ON public.harvests;
CREATE POLICY "Service role full access harvests" ON public.harvests
FOR ALL TO service_role
USING (true)
WITH CHECK (true);
