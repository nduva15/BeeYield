-- ============================================================================
-- Migration: WhatsApp Messaging, Notifications & CEBA AI Bot
-- Date: 2026-12-18
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.whatsapp_user_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  phone_e164 text UNIQUE,
  phone_verified boolean NOT NULL DEFAULT false,
  verification_code_hash text,
  verification_expires_at timestamptz,
  enabled boolean NOT NULL DEFAULT false,
  daily_briefing_enabled boolean NOT NULL DEFAULT true,
  daily_briefing_hour smallint NOT NULL DEFAULT 7 CHECK (daily_briefing_hour BETWEEN 0 AND 23),
  weather_alerts_enabled boolean NOT NULL DEFAULT true,
  hive_alerts_enabled boolean NOT NULL DEFAULT true,
  hourly_report_enabled boolean NOT NULL DEFAULT false,
  ceba_chat_enabled boolean NOT NULL DEFAULT true,
  preferred_language text NOT NULL DEFAULT 'auto' CHECK (preferred_language IN ('en', 'sw', 'auto')),
  quiet_hours_start smallint CHECK (quiet_hours_start IS NULL OR quiet_hours_start BETWEEN 0 AND 23),
  quiet_hours_end smallint CHECK (quiet_hours_end IS NULL OR quiet_hours_end BETWEEN 0 AND 23),
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_user_settings_phone
  ON public.whatsapp_user_settings (phone_e164)
  WHERE phone_e164 IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_whatsapp_user_settings_briefing
  ON public.whatsapp_user_settings (enabled, phone_verified, daily_briefing_enabled, daily_briefing_hour);

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  phone_e164 text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  category text NOT NULL DEFAULT 'ceba_chat' CHECK (
    category IN (
      'ceba_chat',
      'daily_briefing',
      'weather_alert',
      'hive_alert',
      'hourly_report',
      'verification',
      'system'
    )
  ),
  body text NOT NULL CHECK (length(trim(body)) > 0),
  provider text NOT NULL DEFAULT 'dry_run' CHECK (provider IN ('meta_cloud', 'twilio', 'dry_run')),
  provider_message_id text,
  status text NOT NULL DEFAULT 'queued' CHECK (
    status IN ('queued', 'sent', 'delivered', 'read', 'received', 'failed', 'dry_run')
  ),
  ceba_provider text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_user_created
  ON public.whatsapp_messages (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_phone_created
  ON public.whatsapp_messages (phone_e164, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_whatsapp_messages_provider_msg_id
  ON public.whatsapp_messages (provider_message_id)
  WHERE provider_message_id IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'update_updated_at_column'
  ) THEN
    DROP TRIGGER IF EXISTS update_whatsapp_user_settings_updated_at ON public.whatsapp_user_settings;
    CREATE TRIGGER update_whatsapp_user_settings_updated_at
      BEFORE UPDATE ON public.whatsapp_user_settings
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;

ALTER TABLE public.whatsapp_user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_user_settings_owner_or_admin" ON public.whatsapp_user_settings;
CREATE POLICY "whatsapp_user_settings_owner_or_admin"
  ON public.whatsapp_user_settings
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()))
  WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()));

DROP POLICY IF EXISTS "whatsapp_messages_owner_or_admin" ON public.whatsapp_messages;
CREATE POLICY "whatsapp_messages_owner_or_admin"
  ON public.whatsapp_messages
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()))
  WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()));

NOTIFY pgrst, 'reload schema';

COMMIT;
