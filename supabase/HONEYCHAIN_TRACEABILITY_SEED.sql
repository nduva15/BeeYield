-- =================================================================
-- HONEYCHAIN TRACEABILITY SCHEMA UPDATES (hardcoded user seed removed)
-- =================================================================

ALTER TABLE IF EXISTS public.hives ADD COLUMN IF NOT EXISTS has_colony BOOLEAN DEFAULT FALSE;
ALTER TABLE IF EXISTS public.harvests ADD COLUMN IF NOT EXISTS trace_link TEXT;
ALTER TABLE IF EXISTS public.harvests ADD COLUMN IF NOT EXISTS batch_id TEXT;

NOTIFY pgrst, 'reload schema';
