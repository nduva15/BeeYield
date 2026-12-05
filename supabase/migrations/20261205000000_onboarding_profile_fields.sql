-- ============================================================================
-- New-User Onboarding Profile Fields on public.profiles
-- ============================================================================
-- Captures user details (region, farm_name, details/bio), role
-- (farmer, apiarist, commercial_pollinator, researcher, buyer_partner),
-- referral source (heard_from), and onboarding completion status.
-- Safe & idempotent: uses ADD COLUMN IF NOT EXISTS.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS region TEXT,
  ADD COLUMN IF NOT EXISTS farm_name TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS user_role_type TEXT,
  ADD COLUMN IF NOT EXISTS heard_from TEXT,
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_profiles_user_role_type
  ON public.profiles (user_role_type);

CREATE INDEX IF NOT EXISTS idx_profiles_heard_from
  ON public.profiles (heard_from);
