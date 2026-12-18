-- =============================================================================
-- Migration: WhatsApp Poke.com-Style Phone Onboarding & Magic Connect Tokens
--
-- Adds:
--   1. public.whatsapp_connect_tokens
--      One-time short codes for 1-tap `wa.me` / QR deep links (`CONNECT <TOKEN>`)
--      linking a farmer's WhatsApp phone to their authenticated BeeYield account.
--   2. public.whatsapp_guest_farmers
--      Zero-app field farmer state for unlinked farmers chatting directly on
--      WhatsApp before or without creating a web dashboard account.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.whatsapp_connect_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  short_code TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  linked_phone_e164 TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_connect_tokens_user_created
  ON public.whatsapp_connect_tokens (user_id, created_at DESC);

ALTER TABLE public.whatsapp_connect_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_connect_tokens FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.whatsapp_connect_tokens FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON public.whatsapp_connect_tokens TO authenticated;
GRANT ALL ON public.whatsapp_connect_tokens TO service_role;

DROP POLICY IF EXISTS "whatsapp_connect_tokens_service_role_all" ON public.whatsapp_connect_tokens;
CREATE POLICY "whatsapp_connect_tokens_service_role_all"
  ON public.whatsapp_connect_tokens
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "whatsapp_connect_tokens_owner_select" ON public.whatsapp_connect_tokens;
CREATE POLICY "whatsapp_connect_tokens_owner_select"
  ON public.whatsapp_connect_tokens
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "whatsapp_connect_tokens_owner_insert" ON public.whatsapp_connect_tokens;
CREATE POLICY "whatsapp_connect_tokens_owner_insert"
  ON public.whatsapp_connect_tokens
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "whatsapp_connect_tokens_owner_delete" ON public.whatsapp_connect_tokens;
CREATE POLICY "whatsapp_connect_tokens_owner_delete"
  ON public.whatsapp_connect_tokens
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);


CREATE TABLE IF NOT EXISTS public.whatsapp_guest_farmers (
  phone_e164 TEXT PRIMARY KEY,
  display_name TEXT,
  county_or_location TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  hive_count INTEGER,
  primary_crop TEXT,
  preferred_language TEXT NOT NULL DEFAULT 'auto',
  onboarding_step TEXT NOT NULL DEFAULT 'new',
  linked_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  last_inbound_at TIMESTAMPTZ,
  last_outbound_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.whatsapp_guest_farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_guest_farmers FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.whatsapp_guest_farmers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.whatsapp_guest_farmers TO service_role;

DROP POLICY IF EXISTS "whatsapp_guest_farmers_service_role_all" ON public.whatsapp_guest_farmers;
CREATE POLICY "whatsapp_guest_farmers_service_role_all"
  ON public.whatsapp_guest_farmers
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'update_updated_at_column'
  ) THEN
    DROP TRIGGER IF EXISTS trg_whatsapp_guest_farmers_updated_at ON public.whatsapp_guest_farmers;
    CREATE TRIGGER trg_whatsapp_guest_farmers_updated_at
      BEFORE UPDATE ON public.whatsapp_guest_farmers
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
