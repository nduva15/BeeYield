-- ============================================================================
-- Migration: CEBA AI Poke-Pattern Multi-Channel Messaging, Automations,
--            Persistent Memory, Proactive Outreach & Agentic Action Logs
-- Date: 2026-12-18
--
-- Tables created:
--   1. public.ceba_channel_bindings  - Multi-channel bindings & preferences
--   2. public.ceba_messages          - Unified inbound/outbound message ledger
--   3. public.ceba_automations       - Poke-style recipes & NL conditional rules
--   4. public.ceba_memories          - Cross-session persistent user memories
--   5. public.ceba_proactive_runs    - Proactive outreach audit & dedupe ledger
--   6. public.ceba_action_logs       - Chat-first agentic tool execution log
--
-- Security & Advisor Compliance:
--   - Single atomic transaction (BEGIN / NOTIFY / COMMIT)
--   - ENABLE ROW LEVEL SECURITY + FORCE ROW LEVEL SECURITY on all 6 tables
--   - Single InitPlan-wrapped owner-only policy (`(SELECT auth.uid()) = user_id`)
--     per table for `authenticated`
--   - Explicit `service_role` policy & grants for backend cron/webhook workers
--   - Zero `USING (true)` policies for `anon`, `authenticated`, or `public`
--   - `update_updated_at_column()` triggers guarded by `pg_proc` existence check
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. public.ceba_channel_bindings
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_channel_bindings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'sms', 'telegram', 'imessage')),
  address text NOT NULL,
  display_label text,
  verified boolean NOT NULL DEFAULT false,
  verification_code_hash text,
  verification_expires_at timestamptz,
  enabled boolean NOT NULL DEFAULT false,
  daily_briefing_enabled boolean NOT NULL DEFAULT true,
  daily_briefing_hour smallint NOT NULL DEFAULT 7 CHECK (daily_briefing_hour BETWEEN 0 AND 23),
  weather_alerts_enabled boolean NOT NULL DEFAULT true,
  hive_alerts_enabled boolean NOT NULL DEFAULT true,
  hourly_report_enabled boolean NOT NULL DEFAULT false,
  ceba_chat_enabled boolean NOT NULL DEFAULT true,
  proactive_enabled boolean NOT NULL DEFAULT true,
  preferred_language text NOT NULL DEFAULT 'auto' CHECK (preferred_language IN ('en', 'sw', 'auto')),
  quiet_hours_start smallint CHECK (quiet_hours_start IS NULL OR quiet_hours_start BETWEEN 0 AND 23),
  quiet_hours_end smallint CHECK (quiet_hours_end IS NULL OR quiet_hours_end BETWEEN 0 AND 23),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ceba_channel_bindings_user_channel_key UNIQUE (user_id, channel),
  CONSTRAINT ceba_channel_bindings_channel_address_key UNIQUE (channel, address)
);

CREATE INDEX IF NOT EXISTS idx_ceba_channel_bindings_user_id
  ON public.ceba_channel_bindings (user_id);

CREATE INDEX IF NOT EXISTS idx_ceba_channel_bindings_channel_address
  ON public.ceba_channel_bindings (channel, address);

CREATE INDEX IF NOT EXISTS idx_ceba_channel_bindings_proactive
  ON public.ceba_channel_bindings (enabled, verified, proactive_enabled);


-- ============================================================================
-- 2. public.ceba_messages
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'sms', 'telegram', 'imessage')),
  address text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  category text NOT NULL DEFAULT 'ceba_chat' CHECK (
    category IN (
      'ceba_chat',
      'daily_briefing',
      'weather_alert',
      'hive_alert',
      'hourly_report',
      'proactive_recipe',
      'agent_action',
      'verification',
      'system'
    )
  ),
  body text NOT NULL CHECK (length(trim(body)) > 0),
  provider text NOT NULL DEFAULT 'dry_run',
  provider_message_id text,
  status text NOT NULL DEFAULT 'queued' CHECK (
    status IN ('queued', 'sent', 'delivered', 'read', 'received', 'failed', 'dry_run')
  ),
  ceba_provider text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_messages_user_created
  ON public.ceba_messages (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ceba_messages_user_channel_created
  ON public.ceba_messages (user_id, channel, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ceba_messages_channel_provider_msg_id
  ON public.ceba_messages (channel, provider_message_id)
  WHERE provider_message_id IS NOT NULL;


-- ============================================================================
-- 3. public.ceba_automations
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_automations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slug text,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  description text,
  source text NOT NULL DEFAULT 'custom' CHECK (source IN ('preset', 'natural_language', 'custom')),
  trigger_type text NOT NULL CHECK (
    trigger_type IN (
      'schedule',
      'weather_threshold',
      'hourly_datapoint',
      'forage_dearth',
      'task_due',
      'webhook_event'
    )
  ),
  condition_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  natural_language_rule text,
  action_type text NOT NULL DEFAULT 'send_alert' CHECK (
    action_type IN (
      'send_briefing',
      'send_alert',
      'create_task',
      'add_note',
      'run_ceba_prompt'
    )
  ),
  action_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  channel_preference text NOT NULL DEFAULT 'auto' CHECK (
    channel_preference IN ('auto', 'whatsapp', 'sms', 'telegram', 'imessage')
  ),
  schedule_hour smallint CHECK (schedule_hour IS NULL OR schedule_hour BETWEEN 0 AND 23),
  cooldown_minutes integer NOT NULL DEFAULT 360 CHECK (cooldown_minutes >= 0),
  enabled boolean NOT NULL DEFAULT true,
  last_evaluated_at timestamptz,
  last_triggered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_automations_user_enabled
  ON public.ceba_automations (user_id, enabled);

CREATE INDEX IF NOT EXISTS idx_ceba_automations_user_slug
  ON public.ceba_automations (user_id, slug)
  WHERE slug IS NOT NULL;


-- ============================================================================
-- 4. public.ceba_memories
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  memory_key text NOT NULL CHECK (length(trim(memory_key)) > 0),
  category text NOT NULL DEFAULT 'general' CHECK (
    category IN ('preference', 'apiary_fact', 'hive_fact', 'schedule', 'goal', 'general')
  ),
  content text NOT NULL CHECK (length(trim(content)) > 0),
  source_channel text NOT NULL DEFAULT 'dashboard',
  confidence numeric(3,2) NOT NULL DEFAULT 1.00 CHECK (confidence BETWEEN 0 AND 1),
  is_pinned boolean NOT NULL DEFAULT false,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ceba_memories_user_key_key UNIQUE (user_id, memory_key)
);

CREATE INDEX IF NOT EXISTS idx_ceba_memories_user_updated
  ON public.ceba_memories (user_id, updated_at DESC);


-- ============================================================================
-- 5. public.ceba_proactive_runs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_proactive_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  automation_id uuid REFERENCES public.ceba_automations(id) ON DELETE SET NULL,
  run_kind text NOT NULL CHECK (
    run_kind IN (
      'daily_briefing',
      'weather_alert',
      'forage_alert',
      'task_reminder',
      'recipe',
      'webhook_event'
    )
  ),
  dedupe_key text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'sms', 'telegram', 'imessage')),
  status text NOT NULL CHECK (
    status IN (
      'sent',
      'dry_run',
      'suppressed_quiet_hours',
      'suppressed_cooldown',
      'suppressed_disabled',
      'failed'
    )
  ),
  summary text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ceba_proactive_runs_user_dedupe_key UNIQUE (user_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_ceba_proactive_runs_user_created
  ON public.ceba_proactive_runs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ceba_proactive_runs_automation_id
  ON public.ceba_proactive_runs (automation_id)
  WHERE automation_id IS NOT NULL;


-- ============================================================================
-- 6. public.ceba_action_logs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_action_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  channel text NOT NULL DEFAULT 'dashboard' CHECK (
    channel IN ('whatsapp', 'sms', 'telegram', 'imessage', 'dashboard', 'api')
  ),
  tool_name text NOT NULL,
  arguments_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  result_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL CHECK (status IN ('executed', 'rejected', 'failed')),
  target_table text,
  target_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_action_logs_user_created
  ON public.ceba_action_logs (user_id, created_at DESC);


-- ============================================================================
-- 7. updated_at Triggers (guarded by pg_proc check)
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'update_updated_at_column'
  ) THEN
    DROP TRIGGER IF EXISTS update_ceba_channel_bindings_updated_at ON public.ceba_channel_bindings;
    CREATE TRIGGER update_ceba_channel_bindings_updated_at
      BEFORE UPDATE ON public.ceba_channel_bindings
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();

    DROP TRIGGER IF EXISTS update_ceba_automations_updated_at ON public.ceba_automations;
    CREATE TRIGGER update_ceba_automations_updated_at
      BEFORE UPDATE ON public.ceba_automations
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();

    DROP TRIGGER IF EXISTS update_ceba_memories_updated_at ON public.ceba_memories;
    CREATE TRIGGER update_ceba_memories_updated_at
      BEFORE UPDATE ON public.ceba_memories
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;


-- ============================================================================
-- 8. Strict Per-User RLS, FORCE RLS, and Explicit Grants
-- ============================================================================

-- 8.1 public.ceba_channel_bindings
ALTER TABLE public.ceba_channel_bindings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_channel_bindings FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_channel_bindings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_channel_bindings TO authenticated;
GRANT ALL ON public.ceba_channel_bindings TO service_role;

DROP POLICY IF EXISTS "ceba_channel_bindings_owner_only" ON public.ceba_channel_bindings;
CREATE POLICY "ceba_channel_bindings_owner_only"
  ON public.ceba_channel_bindings
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "ceba_channel_bindings_service_role" ON public.ceba_channel_bindings;
CREATE POLICY "ceba_channel_bindings_service_role"
  ON public.ceba_channel_bindings
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 8.2 public.ceba_messages
ALTER TABLE public.ceba_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_messages FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_messages FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_messages TO authenticated;
GRANT ALL ON public.ceba_messages TO service_role;

DROP POLICY IF EXISTS "ceba_messages_owner_only" ON public.ceba_messages;
CREATE POLICY "ceba_messages_owner_only"
  ON public.ceba_messages
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "ceba_messages_service_role" ON public.ceba_messages;
CREATE POLICY "ceba_messages_service_role"
  ON public.ceba_messages
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 8.3 public.ceba_automations
ALTER TABLE public.ceba_automations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_automations FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_automations FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_automations TO authenticated;
GRANT ALL ON public.ceba_automations TO service_role;

DROP POLICY IF EXISTS "ceba_automations_owner_only" ON public.ceba_automations;
CREATE POLICY "ceba_automations_owner_only"
  ON public.ceba_automations
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "ceba_automations_service_role" ON public.ceba_automations;
CREATE POLICY "ceba_automations_service_role"
  ON public.ceba_automations
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 8.4 public.ceba_memories
ALTER TABLE public.ceba_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_memories FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_memories FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_memories TO authenticated;
GRANT ALL ON public.ceba_memories TO service_role;

DROP POLICY IF EXISTS "ceba_memories_owner_only" ON public.ceba_memories;
CREATE POLICY "ceba_memories_owner_only"
  ON public.ceba_memories
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "ceba_memories_service_role" ON public.ceba_memories;
CREATE POLICY "ceba_memories_service_role"
  ON public.ceba_memories
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 8.5 public.ceba_proactive_runs
ALTER TABLE public.ceba_proactive_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_proactive_runs FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_proactive_runs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_proactive_runs TO authenticated;
GRANT ALL ON public.ceba_proactive_runs TO service_role;

DROP POLICY IF EXISTS "ceba_proactive_runs_owner_only" ON public.ceba_proactive_runs;
CREATE POLICY "ceba_proactive_runs_owner_only"
  ON public.ceba_proactive_runs
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "ceba_proactive_runs_service_role" ON public.ceba_proactive_runs;
CREATE POLICY "ceba_proactive_runs_service_role"
  ON public.ceba_proactive_runs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 8.6 public.ceba_action_logs
ALTER TABLE public.ceba_action_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_action_logs FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_action_logs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_action_logs TO authenticated;
GRANT ALL ON public.ceba_action_logs TO service_role;

DROP POLICY IF EXISTS "ceba_action_logs_owner_only" ON public.ceba_action_logs;
CREATE POLICY "ceba_action_logs_owner_only"
  ON public.ceba_action_logs
  FOR ALL
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "ceba_action_logs_service_role" ON public.ceba_action_logs;
CREATE POLICY "ceba_action_logs_service_role"
  ON public.ceba_action_logs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

NOTIFY pgrst, 'reload schema';

COMMIT;
