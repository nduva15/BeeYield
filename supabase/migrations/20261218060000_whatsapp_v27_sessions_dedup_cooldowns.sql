-- ============================================================================
-- Migration: WhatsApp Cloud API v27.0 Sessions, WAMID Deduplication & Cooldowns
-- Date: 2026-12-18
--
-- Scope:
--   1. public.wa_farmer_sessions: verified WhatsApp wa_id <-> farmer_id/user_id
--      mapping, preferred language, and 24-hour customer service window tracking.
--   2. public.wa_message_dedup: atomic wamid idempotency ledger (service_role only).
--   3. public.wa_alert_cooldowns: per-(farmer_id, hive_id, alert_type) alert
--      cooldowns (4h CRITICAL, 12h non-critical) and EAT quiet-hours deferral.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 0. Fallback updated_at trigger function (for clean Postgres without core fn)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.wa_v27_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. public.wa_farmer_sessions
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.wa_farmer_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wa_id text NOT NULL UNIQUE,
  farmer_id uuid NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  phone_e164 text NOT NULL,
  preferred_language text NOT NULL DEFAULT 'en'
    CONSTRAINT wa_farmer_sessions_preferred_language_check
    CHECK (preferred_language IN ('en', 'sw', 'sheng', 'auto')),
  verified boolean NOT NULL DEFAULT false,
  last_inbound_at timestamptz,
  window_expires_at timestamptz,
  last_outbound_at timestamptz,
  session_state jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wa_farmer_sessions_farmer_id
  ON public.wa_farmer_sessions (farmer_id);

CREATE INDEX IF NOT EXISTS idx_wa_farmer_sessions_user_id
  ON public.wa_farmer_sessions (user_id);

CREATE INDEX IF NOT EXISTS idx_wa_farmer_sessions_window_expires_at
  ON public.wa_farmer_sessions (window_expires_at);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'update_updated_at_column'
  ) THEN
    DROP TRIGGER IF EXISTS trg_wa_farmer_sessions_updated_at ON public.wa_farmer_sessions;
    CREATE TRIGGER trg_wa_farmer_sessions_updated_at
      BEFORE UPDATE ON public.wa_farmer_sessions
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();
  ELSE
    DROP TRIGGER IF EXISTS trg_wa_farmer_sessions_updated_at ON public.wa_farmer_sessions;
    CREATE TRIGGER trg_wa_farmer_sessions_updated_at
      BEFORE UPDATE ON public.wa_farmer_sessions
      FOR EACH ROW
      EXECUTE FUNCTION public.wa_v27_set_updated_at();
  END IF;
END $$;

ALTER TABLE public.wa_farmer_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_farmer_sessions FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.wa_farmer_sessions FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wa_farmer_sessions TO authenticated;
GRANT ALL ON public.wa_farmer_sessions TO service_role;

DROP POLICY IF EXISTS "wa_farmer_sessions_owner_only" ON public.wa_farmer_sessions;
CREATE POLICY "wa_farmer_sessions_owner_only"
  ON public.wa_farmer_sessions
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "wa_farmer_sessions_service_role" ON public.wa_farmer_sessions;
CREATE POLICY "wa_farmer_sessions_service_role"
  ON public.wa_farmer_sessions
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ============================================================================
-- 2. public.wa_message_dedup
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.wa_message_dedup (
  wamid text PRIMARY KEY,
  wa_id text NOT NULL,
  message_type text NOT NULL
    CONSTRAINT wa_message_dedup_message_type_check
    CHECK (message_type IN ('text', 'audio', 'image', 'interactive', 'button', 'location', 'unknown')),
  status text NOT NULL DEFAULT 'accepted'
    CONSTRAINT wa_message_dedup_status_check
    CHECK (status IN ('accepted', 'published', 'processed', 'failed')),
  payload_hash text,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')
);

CREATE INDEX IF NOT EXISTS idx_wa_message_dedup_wa_id_received
  ON public.wa_message_dedup (wa_id, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_wa_message_dedup_expires_at
  ON public.wa_message_dedup (expires_at);

ALTER TABLE public.wa_message_dedup ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_message_dedup FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.wa_message_dedup FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.wa_message_dedup TO service_role;

DROP POLICY IF EXISTS "wa_message_dedup_service_role" ON public.wa_message_dedup;
CREATE POLICY "wa_message_dedup_service_role"
  ON public.wa_message_dedup
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ============================================================================
-- 3. public.wa_alert_cooldowns
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.wa_alert_cooldowns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  farmer_id uuid NOT NULL,
  wa_id text NOT NULL,
  hive_id text NOT NULL,
  alert_type text NOT NULL,
  severity text NOT NULL
    CONSTRAINT wa_alert_cooldowns_severity_check
    CHECK (severity IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'ADVISORY')),
  last_sent_at timestamptz,
  cooldown_until timestamptz,
  deferred_until timestamptz,
  deferred_payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_wa_alert_cooldowns_farmer_hive_type UNIQUE (farmer_id, hive_id, alert_type)
);

CREATE INDEX IF NOT EXISTS idx_wa_alert_cooldowns_farmer_hive_type
  ON public.wa_alert_cooldowns (farmer_id, hive_id, alert_type);

CREATE INDEX IF NOT EXISTS idx_wa_alert_cooldowns_user_id
  ON public.wa_alert_cooldowns (user_id);

CREATE INDEX IF NOT EXISTS idx_wa_alert_cooldowns_deferred_until
  ON public.wa_alert_cooldowns (deferred_until)
  WHERE deferred_until IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'update_updated_at_column'
  ) THEN
    DROP TRIGGER IF EXISTS trg_wa_alert_cooldowns_updated_at ON public.wa_alert_cooldowns;
    CREATE TRIGGER trg_wa_alert_cooldowns_updated_at
      BEFORE UPDATE ON public.wa_alert_cooldowns
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();
  ELSE
    DROP TRIGGER IF EXISTS trg_wa_alert_cooldowns_updated_at ON public.wa_alert_cooldowns;
    CREATE TRIGGER trg_wa_alert_cooldowns_updated_at
      BEFORE UPDATE ON public.wa_alert_cooldowns
      FOR EACH ROW
      EXECUTE FUNCTION public.wa_v27_set_updated_at();
  END IF;
END $$;

ALTER TABLE public.wa_alert_cooldowns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wa_alert_cooldowns FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.wa_alert_cooldowns FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wa_alert_cooldowns TO authenticated;
GRANT ALL ON public.wa_alert_cooldowns TO service_role;

DROP POLICY IF EXISTS "wa_alert_cooldowns_owner_only" ON public.wa_alert_cooldowns;
CREATE POLICY "wa_alert_cooldowns_owner_only"
  ON public.wa_alert_cooldowns
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "wa_alert_cooldowns_service_role" ON public.wa_alert_cooldowns;
CREATE POLICY "wa_alert_cooldowns_service_role"
  ON public.wa_alert_cooldowns
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

NOTIFY pgrst, 'reload schema';

COMMIT;
