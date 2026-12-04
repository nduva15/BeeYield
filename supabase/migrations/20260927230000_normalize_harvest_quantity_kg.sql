-- Migration: Ensure quantity_kg and harvest_date columns exist and enforce per-user RLS on public.harvests.
-- Hardcoded per-user harvest normalization removed.

ALTER TABLE public.harvests ADD COLUMN IF NOT EXISTS quantity_kg NUMERIC;
ALTER TABLE public.harvests ADD COLUMN IF NOT EXISTS harvest_date DATE;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'date') THEN
        EXECUTE 'UPDATE public.harvests SET harvest_date = date::date WHERE harvest_date IS NULL';
    ELSIF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'harvested_on') THEN
        EXECUTE 'UPDATE public.harvests SET harvest_date = harvested_on::date WHERE harvest_date IS NULL';
    ELSIF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'created_at') THEN
        EXECUTE 'UPDATE public.harvests SET harvest_date = created_at::date WHERE harvest_date IS NULL';
    END IF;
END $$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'weight_kg') THEN
        EXECUTE 'UPDATE public.harvests SET quantity_kg = weight_kg WHERE quantity_kg IS NULL AND weight_kg IS NOT NULL';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'yield_kg') THEN
        EXECUTE 'UPDATE public.harvests SET quantity_kg = yield_kg WHERE quantity_kg IS NULL AND yield_kg IS NOT NULL';
    END IF;
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'harvests' AND column_name = 'quantity') THEN
        EXECUTE 'UPDATE public.harvests SET quantity_kg = quantity::numeric WHERE quantity_kg IS NULL AND quantity IS NOT NULL';
    END IF;
END $$;

ALTER TABLE public.harvests ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'harvests' AND policyname = 'Users can view their own harvests'
    ) THEN
        CREATE POLICY "Users can view their own harvests" ON public.harvests FOR SELECT USING (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'harvests' AND policyname = 'Users can insert their own harvests'
    ) THEN
        CREATE POLICY "Users can insert their own harvests" ON public.harvests FOR INSERT WITH CHECK (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'harvests' AND policyname = 'Users can update their own harvests'
    ) THEN
        CREATE POLICY "Users can update their own harvests" ON public.harvests FOR UPDATE USING (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'harvests' AND policyname = 'Users can delete their own harvests'
    ) THEN
        CREATE POLICY "Users can delete their own harvests" ON public.harvests FOR DELETE USING (auth.uid() = user_id);
    END IF;
END $$;
