-- ============================================================================
-- Migration: WhatsApp Multimodal Media, Voice Preferences, Language Widening,
--            Proactive Template/Cap Statuses & Agronomist Escalations
-- Date: 2026-12-18
--
-- Scope:
--   1. Upgrade public.whatsapp_user_settings & public.ceba_channel_bindings
--      with voice reply preferences, timezone, Meta 2026 AI disclosure
--      timestamp, and widened preferred_language ('en', 'sw', 'sheng', 'auto').
--   2. Upgrade public.ceba_messages & public.whatsapp_messages with multimodal
--      media metadata columns and unified category CHECK constraints.
--   3. Widen CHECK constraints on public.ceba_automations (trigger_type,
--      action_type) and public.ceba_proactive_runs (status).
--   4. Create public.agronomist_escalations with composite indexes, updated_at
--      trigger, FORCE RLS, and a single InitPlan-optimized owner/admin policy.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Upgrade public.whatsapp_user_settings and public.ceba_channel_bindings
-- ============================================================================
DO $$
DECLARE
  v_table text;
  v_constraint record;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['whatsapp_user_settings', 'ceba_channel_bindings']
  LOOP
    IF to_regclass(format('public.%I', v_table)) IS NOT NULL THEN
      -- voice_reply_enabled
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'voice_reply_enabled'
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD COLUMN voice_reply_enabled boolean NOT NULL DEFAULT false',
          v_table
        );
      END IF;

      -- voice_reply_mode
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'voice_reply_mode'
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD COLUMN voice_reply_mode text NOT NULL DEFAULT %L',
          v_table,
          'mirror'
        );
      END IF;

      FOR v_constraint IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_attribute a
          ON a.attrelid = c.conrelid
         AND a.attnum = ANY(c.conkey)
        WHERE c.conrelid = format('public.%I', v_table)::regclass
          AND c.contype = 'c'
          AND array_length(c.conkey, 1) = 1
          AND a.attname = 'voice_reply_mode'
      LOOP
        EXECUTE format(
          'ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',
          v_table,
          v_constraint.conname
        );
      END LOOP;

      EXECUTE format(
        'ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',
        v_table,
        v_table || '_voice_reply_mode_check'
      );
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (voice_reply_mode IN (''off'', ''mirror'', ''always''))',
        v_table,
        v_table || '_voice_reply_mode_check'
      );

      -- timezone
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'timezone'
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD COLUMN timezone text NOT NULL DEFAULT %L',
          v_table,
          'Africa/Nairobi'
        );
      END IF;

      -- ai_disclosed_at (Meta 2026 first-contact AI disclosure timestamp)
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'ai_disclosed_at'
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD COLUMN ai_disclosed_at timestamptz',
          v_table
        );
      END IF;

      -- Widen preferred_language CHECK constraint cleanly
      IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'preferred_language'
      ) THEN
        FOR v_constraint IN
          SELECT c.conname
          FROM pg_constraint c
          JOIN pg_attribute a
            ON a.attrelid = c.conrelid
           AND a.attnum = ANY(c.conkey)
          WHERE c.conrelid = format('public.%I', v_table)::regclass
            AND c.contype = 'c'
            AND array_length(c.conkey, 1) = 1
            AND a.attname = 'preferred_language'
        LOOP
          EXECUTE format(
            'ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',
            v_table,
            v_constraint.conname
          );
        END LOOP;

        EXECUTE format(
          'ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',
          v_table,
          v_table || '_preferred_language_check'
        );
        EXECUTE format(
          'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (preferred_language IN (''en'', ''sw'', ''sheng'', ''auto''))',
          v_table,
          v_table || '_preferred_language_check'
        );
      END IF;
    END IF;
  END LOOP;
END $$;


-- ============================================================================
-- 2. Upgrade public.ceba_messages and public.whatsapp_messages
-- ============================================================================
DO $$
DECLARE
  v_table text;
  v_constraint record;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['ceba_messages', 'whatsapp_messages']
  LOOP
    IF to_regclass(format('public.%I', v_table)) IS NOT NULL THEN
      -- media_type
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'media_type'
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD COLUMN media_type text NOT NULL DEFAULT %L',
          v_table,
          'text'
        );
      END IF;

      FOR v_constraint IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_attribute a
          ON a.attrelid = c.conrelid
         AND a.attnum = ANY(c.conkey)
        WHERE c.conrelid = format('public.%I', v_table)::regclass
          AND c.contype = 'c'
          AND array_length(c.conkey, 1) = 1
          AND a.attname = 'media_type'
      LOOP
        EXECUTE format(
          'ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',
          v_table,
          v_constraint.conname
        );
      END LOOP;

      EXECUTE format(
        'ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',
        v_table,
        v_table || '_media_type_check'
      );
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (media_type IN (''text'', ''image'', ''audio'', ''voice'', ''video'', ''document'', ''interactive'', ''template'', ''location''))',
        v_table,
        v_table || '_media_type_check'
      );

      -- media_url
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'media_url'
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD COLUMN media_url text',
          v_table
        );
      END IF;

      -- media_mime_type
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'media_mime_type'
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD COLUMN media_mime_type text',
          v_table
        );
      END IF;

      -- provider_media_id
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'provider_media_id'
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD COLUMN provider_media_id text',
          v_table
        );
      END IF;

      -- reply_audio_url
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'reply_audio_url'
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD COLUMN reply_audio_url text',
          v_table
        );
      END IF;

      -- template_name
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'template_name'
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD COLUMN template_name text',
          v_table
        );
      END IF;

      -- media_analysis_json
      IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'media_analysis_json'
      ) THEN
        EXECUTE format(
          'ALTER TABLE public.%I ADD COLUMN media_analysis_json jsonb',
          v_table
        );
      END IF;

      -- Replace old category CHECK constraint with unified constraint
      IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = v_table
          AND column_name = 'category'
      ) THEN
        FOR v_constraint IN
          SELECT c.conname
          FROM pg_constraint c
          JOIN pg_attribute a
            ON a.attrelid = c.conrelid
           AND a.attnum = ANY(c.conkey)
          WHERE c.conrelid = format('public.%I', v_table)::regclass
            AND c.contype = 'c'
            AND array_length(c.conkey, 1) = 1
            AND a.attname = 'category'
        LOOP
          EXECUTE format(
            'ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',
            v_table,
            v_constraint.conname
          );
        END LOOP;

        EXECUTE format(
          'ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I',
          v_table,
          v_table || '_category_check'
        );
        EXECUTE format(
          'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (category IN (''ceba_chat'', ''daily_briefing'', ''weather_alert'', ''hive_alert'', ''hourly_report'', ''proactive_recipe'', ''agent_action'', ''media_diagnostic'', ''voice_note'', ''agronomist_escalation'', ''template_alert'', ''verification'', ''system''))',
          v_table,
          v_table || '_category_check'
        );
      END IF;
    END IF;
  END LOOP;
END $$;


-- ============================================================================
-- 3. Upgrade public.ceba_automations and public.ceba_proactive_runs constraints
-- ============================================================================
DO $$
DECLARE
  v_constraint record;
BEGIN
  IF to_regclass('public.ceba_automations') IS NOT NULL THEN
    -- Widen trigger_type CHECK constraint
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'ceba_automations'
        AND column_name = 'trigger_type'
    ) THEN
      FOR v_constraint IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_attribute a
          ON a.attrelid = c.conrelid
         AND a.attnum = ANY(c.conkey)
        WHERE c.conrelid = 'public.ceba_automations'::regclass
          AND c.contype = 'c'
          AND array_length(c.conkey, 1) = 1
          AND a.attname = 'trigger_type'
      LOOP
        EXECUTE format(
          'ALTER TABLE public.ceba_automations DROP CONSTRAINT IF EXISTS %I',
          v_constraint.conname
        );
      END LOOP;

      ALTER TABLE public.ceba_automations
        DROP CONSTRAINT IF EXISTS ceba_automations_trigger_type_check;
      ALTER TABLE public.ceba_automations
        ADD CONSTRAINT ceba_automations_trigger_type_check
        CHECK (
          trigger_type IN (
            'schedule',
            'weather_threshold',
            'hourly_datapoint',
            'forage_dearth',
            'task_due',
            'webhook_event',
            'media_diagnostic',
            'vision_pathology',
            'acoustic_anomaly'
          )
        );
    END IF;

    -- Widen action_type CHECK constraint
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'ceba_automations'
        AND column_name = 'action_type'
    ) THEN
      FOR v_constraint IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_attribute a
          ON a.attrelid = c.conrelid
         AND a.attnum = ANY(c.conkey)
        WHERE c.conrelid = 'public.ceba_automations'::regclass
          AND c.contype = 'c'
          AND array_length(c.conkey, 1) = 1
          AND a.attname = 'action_type'
      LOOP
        EXECUTE format(
          'ALTER TABLE public.ceba_automations DROP CONSTRAINT IF EXISTS %I',
          v_constraint.conname
        );
      END LOOP;

      ALTER TABLE public.ceba_automations
        DROP CONSTRAINT IF EXISTS ceba_automations_action_type_check;
      ALTER TABLE public.ceba_automations
        ADD CONSTRAINT ceba_automations_action_type_check
        CHECK (
          action_type IN (
            'send_briefing',
            'send_alert',
            'create_task',
            'add_note',
            'run_ceba_prompt',
            'escalate_agronomist',
            'send_template'
          )
        );
    END IF;
  END IF;

  IF to_regclass('public.ceba_proactive_runs') IS NOT NULL THEN
    -- Widen status CHECK constraint
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'ceba_proactive_runs'
        AND column_name = 'status'
    ) THEN
      FOR v_constraint IN
        SELECT c.conname
        FROM pg_constraint c
        JOIN pg_attribute a
          ON a.attrelid = c.conrelid
         AND a.attnum = ANY(c.conkey)
        WHERE c.conrelid = 'public.ceba_proactive_runs'::regclass
          AND c.contype = 'c'
          AND array_length(c.conkey, 1) = 1
          AND a.attname = 'status'
      LOOP
        EXECUTE format(
          'ALTER TABLE public.ceba_proactive_runs DROP CONSTRAINT IF EXISTS %I',
          v_constraint.conname
        );
      END LOOP;

      ALTER TABLE public.ceba_proactive_runs
        DROP CONSTRAINT IF EXISTS ceba_proactive_runs_status_check;
      ALTER TABLE public.ceba_proactive_runs
        ADD CONSTRAINT ceba_proactive_runs_status_check
        CHECK (
          status IN (
            'sent',
            'sent_via_template',
            'dry_run',
            'suppressed_quiet_hours',
            'suppressed_cooldown',
            'suppressed_disabled',
            'suppressed_outside_24h_window',
            'suppressed_daily_cap',
            'failed'
          )
        );
    END IF;
  END IF;
END $$;


-- ============================================================================
-- 4. Create public.agronomist_escalations
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.agronomist_escalations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  apiary_id uuid,
  hive_id uuid,
  hive_name text,
  channel text NOT NULL DEFAULT 'whatsapp'
    CONSTRAINT agronomist_escalations_channel_check
    CHECK (channel IN ('whatsapp', 'sms', 'telegram', 'imessage', 'dashboard', 'api')),
  source_message_id uuid,
  reason text NOT NULL,
  severity text NOT NULL DEFAULT 'medium'
    CONSTRAINT agronomist_escalations_severity_check
    CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status text NOT NULL DEFAULT 'open'
    CONSTRAINT agronomist_escalations_status_check
    CHECK (status IN ('open', 'in_review', 'resolved', 'dismissed')),
  media_type text,
  media_url text,
  media_analysis_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  ai_summary text,
  agronomist_notes text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agronomist_escalations_user_created
  ON public.agronomist_escalations (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agronomist_escalations_status_severity
  ON public.agronomist_escalations (status, severity);

-- updated_at trigger reusing public.update_updated_at_column()
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'update_updated_at_column'
  ) THEN
    DROP TRIGGER IF EXISTS update_agronomist_escalations_updated_at
      ON public.agronomist_escalations;
    CREATE TRIGGER update_agronomist_escalations_updated_at
      BEFORE UPDATE ON public.agronomist_escalations
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;

-- Strict RLS + FORCE RLS + Explicit Grants
ALTER TABLE public.agronomist_escalations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agronomist_escalations FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.agronomist_escalations FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agronomist_escalations TO authenticated;
GRANT ALL ON public.agronomist_escalations TO service_role;

DROP POLICY IF EXISTS "agronomist_escalations_owner_or_admin_all"
  ON public.agronomist_escalations;
CREATE POLICY "agronomist_escalations_owner_or_admin_all"
  ON public.agronomist_escalations
  FOR ALL
  TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    OR (SELECT public.is_admin())
  )
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    OR (SELECT public.is_admin())
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
