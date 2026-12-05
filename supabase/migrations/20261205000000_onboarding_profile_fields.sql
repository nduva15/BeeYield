-- ============================================================================
-- New-User Onboarding Profile Fields on public.profiles
-- ============================================================================
-- Captures user details (region, farm_name, details/bio), occupation
-- (farmer, apiarist, pollination), referral source (heard_from), and
-- onboarding completion status, and enables Realtime updates to Admin Dashboard.
-- Safe & idempotent: uses ADD COLUMN IF NOT EXISTS.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS id_number TEXT,
  ADD COLUMN IF NOT EXISTS acres NUMERIC(10, 2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS region TEXT,
  ADD COLUMN IF NOT EXISTS farm_name TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS occupation TEXT,
  ADD COLUMN IF NOT EXISTS user_role_type TEXT,
  ADD COLUMN IF NOT EXISTS heard_from TEXT,
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ;

ALTER TABLE public.apiaries
  ADD COLUMN IF NOT EXISTS acres NUMERIC(10, 2) DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_profiles_occupation
  ON public.profiles (occupation);

CREATE INDEX IF NOT EXISTS idx_profiles_user_role_type
  ON public.profiles (user_role_type);

CREATE INDEX IF NOT EXISTS idx_profiles_heard_from
  ON public.profiles (heard_from);

-- Ensure public.profiles broadcasts Realtime events so Admin Dashboard updates live
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
       FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'profiles'
     )
  THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
  END IF;
END $$;
