-- ============================================================================
-- Migration: CEBA AI Poke v2 — Per-User Poke Kitchen Webhook Keys & Timezones
-- Date: 2026-12-18
--
-- Changes:
--   1. Add `timezone` (default 'Africa/Nairobi') to `public.ceba_channel_bindings`
--      and `public.whatsapp_user_settings`.
--   2. Create `public.ceba_webhook_keys` for per-user Poke Kitchen API keys
--      (SHA-256 hashed, prefix-masked, revocable).
--   3. Enforce RLS + FORCE RLS with a single InitPlan-wrapped `FOR ALL TO authenticated`
--      policy (`ceba_webhook_keys_user_or_admin`), zero `anon` policies, and zero
--      `WITH CHECK (true)`.
-- ============================================================================

BEGIN;

-- 1. Per-user IANA timezone on channel bindings and WhatsApp settings
ALTER TABLE public.ceba_channel_bindings
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Africa/Nairobi';

ALTER TABLE public.whatsapp_user_settings
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Africa/Nairobi';

-- 2. Per-user Poke Kitchen Webhook Keys
CREATE TABLE IF NOT EXISTS public.ceba_webhook_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(trim(label)) > 0),
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  revoked boolean NOT NULL DEFAULT false,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_webhook_keys_user_created
  ON public.ceba_webhook_keys (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ceba_webhook_keys_active_hash
  ON public.ceba_webhook_keys (key_hash)
  WHERE revoked = false;

-- 3. Strict Per-User RLS + FORCE RLS + Explicit Grants
ALTER TABLE public.ceba_webhook_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_webhook_keys FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_webhook_keys FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_webhook_keys TO authenticated;
GRANT ALL ON public.ceba_webhook_keys TO service_role;

DROP POLICY IF EXISTS "ceba_webhook_keys_user_or_admin" ON public.ceba_webhook_keys;
CREATE POLICY "ceba_webhook_keys_user_or_admin"
  ON public.ceba_webhook_keys
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()))
  WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()));

NOTIFY pgrst, 'reload schema';

COMMIT;
