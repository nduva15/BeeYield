-- ============================================================================
-- Migration: CEBA AI 5-Pillar Product Blueprint
--            Shared Recipe Packs, Proactive Scheduler, Hive Episode Watchdog,
--            IoT Sensor Devices & Readings, Poke Kitchen Outbound Hooks,
--            and RBAC/JsonLogic Extensions
-- Date: 2026-12-18
--
-- Tables created:
--   1. public.ceba_shared_recipe_packs - Cooperative recipe pack sharing
--   2. public.ceba_scheduled_jobs      - Natural-language proactive scheduler
--   3. public.ceba_hive_episodes       - Longitudinal hive watchdog & follow-ups
--   4. public.ceba_sensor_devices      - Registered IoT & telemetry hardware nodes
--   5. public.ceba_sensor_readings     - Time-series verified sensor readings
--   6. public.ceba_kitchen_hooks       - Outbound Poke Kitchen webhook hooks
--
-- Columns added (idempotent):
--   - public.ceba_webhook_keys: role, scopes
--   - public.ceba_automations:  jsonlogic_json, farm_block, crop_pack_slug,
--                               crop_pack_version, shared_from_code
--
-- Security & Advisor Compliance:
--   - Single atomic transaction (BEGIN / NOTIFY / COMMIT)
--   - ENABLE ROW LEVEL SECURITY + FORCE ROW LEVEL SECURITY on all 6 tables
--   - InitPlan-wrapped owner-or-sole-admin policies (`(SELECT auth.uid())`,
--     `(SELECT private.is_sole_verified_admin())`) for `authenticated`
--   - Public-read + owner-only write policies on `ceba_shared_recipe_packs`
--   - Explicit `service_role` policies & grants for backend cron/workers
--   - Zero `anon` policies, zero `WITH CHECK (true)` for `authenticated`/`anon`/`public`
--   - `update_updated_at_column()` triggers guarded by `pg_proc` check
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. public.ceba_shared_recipe_packs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_shared_recipe_packs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  share_code text NOT NULL UNIQUE,
  title text NOT NULL CHECK (length(trim(title)) > 0),
  description text,
  crop_type text,
  season_tag text,
  rules_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  jsonlogic_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  version text NOT NULL DEFAULT '1.0.0',
  is_public boolean NOT NULL DEFAULT true,
  clone_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_shared_recipe_packs_user_created
  ON public.ceba_shared_recipe_packs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ceba_shared_recipe_packs_public_crop
  ON public.ceba_shared_recipe_packs (is_public, crop_type);


-- ============================================================================
-- 2. public.ceba_scheduled_jobs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_scheduled_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  apiary_id uuid,
  hive_id uuid,
  hive_name text,
  farm_block text,
  crop_type text,
  job_type text NOT NULL CHECK (
    job_type IN (
      'inspection_followup',
      'feeding_reminder',
      'pollination_placement',
      'bloom_window_check',
      'spray_safety_warning',
      'morning_prep_checklist',
      'varroa_recheck',
      'custom_reminder'
    )
  ),
  title text NOT NULL CHECK (length(trim(title)) > 0),
  instructions text,
  scheduled_for timestamptz NOT NULL,
  timezone text NOT NULL DEFAULT 'Africa/Nairobi',
  channel text NOT NULL DEFAULT 'whatsapp' CHECK (
    channel IN ('whatsapp', 'sms', 'telegram', 'imessage', 'auto')
  ),
  whatsapp_template_name text,
  template_params_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'dispatched', 'completed', 'cancelled', 'failed')
  ),
  recurrence_rule text,
  source_utterance text,
  linked_record_id uuid,
  dispatched_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_scheduled_jobs_pending_due
  ON public.ceba_scheduled_jobs (scheduled_for)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_ceba_scheduled_jobs_user_status_due
  ON public.ceba_scheduled_jobs (user_id, status, scheduled_for);


-- ============================================================================
-- 3. public.ceba_hive_episodes
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_hive_episodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  apiary_id uuid,
  hive_id uuid,
  hive_name text NOT NULL CHECK (length(trim(hive_name)) > 0),
  episode_type text NOT NULL CHECK (
    episode_type IN (
      'varroa_elevated',
      'queen_cells',
      'brood_chilling',
      'ant_intrusion',
      'treatment_applied',
      'absconding_risk',
      'weight_drop',
      'swarming_risk',
      'queenless_risk',
      'weather_forage_conflict',
      'inspection_note',
      'queen_confirmed_visual'
    )
  ),
  severity text NOT NULL DEFAULT 'medium' CHECK (
    severity IN ('low', 'medium', 'high', 'critical')
  ),
  summary text NOT NULL,
  metrics_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  source text NOT NULL DEFAULT 'watchdog',
  observed_at timestamptz NOT NULL DEFAULT now(),
  followup_due_at timestamptz,
  followup_prompt text,
  followup_status text NOT NULL DEFAULT 'none' CHECK (
    followup_status IN ('none', 'scheduled', 'nudged', 'verified', 'dismissed')
  ),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_hive_episodes_followup_due
  ON public.ceba_hive_episodes (followup_due_at)
  WHERE followup_status = 'scheduled';

CREATE INDEX IF NOT EXISTS idx_ceba_hive_episodes_user_hive_observed
  ON public.ceba_hive_episodes (user_id, hive_name, observed_at DESC);


-- ============================================================================
-- 4. public.ceba_sensor_devices
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_sensor_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_uid text NOT NULL,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  protocol text NOT NULL CHECK (
    protocol IN ('lorawan', 'mqtt', 'http_webhook', 'apisense', 'plip')
  ),
  device_type text NOT NULL CHECK (
    device_type IN (
      'hive_scale',
      'brood_sensor',
      'microclimate_node',
      'soil_moisture',
      'irrigation_valve',
      'weather_station',
      'acoustic_node'
    )
  ),
  apiary_id uuid,
  hive_id uuid,
  hive_name text,
  farm_block text,
  mqtt_topic text,
  metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'offline')),
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ceba_sensor_devices_user_device_uid_key UNIQUE (user_id, device_uid)
);

CREATE INDEX IF NOT EXISTS idx_ceba_sensor_devices_user_status
  ON public.ceba_sensor_devices (user_id, status);


-- ============================================================================
-- 5. public.ceba_sensor_readings
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_sensor_readings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_id uuid REFERENCES public.ceba_sensor_devices(id) ON DELETE SET NULL,
  device_uid text,
  hive_id uuid,
  hive_name text,
  farm_block text,
  source_protocol text NOT NULL DEFAULT 'http_webhook',
  weight_kg numeric(8,3),
  weight_delta_24h_kg numeric(8,3),
  brood_temp_c numeric(5,2),
  brood_temp_swing_c numeric(5,2),
  ambient_temp_c numeric(5,2),
  humidity_pct numeric(5,2),
  acoustic_peak_hz numeric(7,2),
  acoustic_event text,
  foraging_activity_index numeric(5,3),
  soil_moisture_pct numeric(5,2),
  raw_payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_sensor_readings_user_hive_recorded
  ON public.ceba_sensor_readings (user_id, hive_name, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_ceba_sensor_readings_user_recorded
  ON public.ceba_sensor_readings (user_id, recorded_at DESC);


-- ============================================================================
-- 6. public.ceba_kitchen_hooks
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ceba_kitchen_hooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  hook_type text NOT NULL CHECK (
    hook_type IN (
      'qr_traceability_batch',
      'erp_inventory_sync',
      'mpesa_payout_trigger',
      'custom_webhook'
    )
  ),
  target_url text,
  signing_secret_hash text,
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  last_triggered_at timestamptz,
  last_status text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_kitchen_hooks_user_type
  ON public.ceba_kitchen_hooks (user_id, hook_type);


-- ============================================================================
-- 7. Idempotent Extensions to ceba_webhook_keys & ceba_automations
-- ============================================================================
DO $$
BEGIN
  IF to_regclass('public.ceba_webhook_keys') IS NOT NULL THEN
    ALTER TABLE public.ceba_webhook_keys
      ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'developer';
    ALTER TABLE public.ceba_webhook_keys
      ADD COLUMN IF NOT EXISTS scopes text[] NOT NULL DEFAULT ARRAY[
        'ingest:telemetry',
        'devices:manage',
        'recipes:read',
        'recipes:deploy',
        'hooks:dispatch'
      ];
  END IF;
END $$;

DO $$
BEGIN
  IF to_regclass('public.ceba_automations') IS NOT NULL THEN
    ALTER TABLE public.ceba_automations
      ADD COLUMN IF NOT EXISTS jsonlogic_json jsonb;
    ALTER TABLE public.ceba_automations
      ADD COLUMN IF NOT EXISTS farm_block text;
    ALTER TABLE public.ceba_automations
      ADD COLUMN IF NOT EXISTS crop_pack_slug text;
    ALTER TABLE public.ceba_automations
      ADD COLUMN IF NOT EXISTS crop_pack_version text;
    ALTER TABLE public.ceba_automations
      ADD COLUMN IF NOT EXISTS shared_from_code text;
  END IF;
END $$;


-- ============================================================================
-- 8. updated_at Triggers (guarded by pg_proc check)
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
    DROP TRIGGER IF EXISTS update_ceba_shared_recipe_packs_updated_at ON public.ceba_shared_recipe_packs;
    CREATE TRIGGER update_ceba_shared_recipe_packs_updated_at
      BEFORE UPDATE ON public.ceba_shared_recipe_packs
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();

    DROP TRIGGER IF EXISTS update_ceba_scheduled_jobs_updated_at ON public.ceba_scheduled_jobs;
    CREATE TRIGGER update_ceba_scheduled_jobs_updated_at
      BEFORE UPDATE ON public.ceba_scheduled_jobs
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();

    DROP TRIGGER IF EXISTS update_ceba_hive_episodes_updated_at ON public.ceba_hive_episodes;
    CREATE TRIGGER update_ceba_hive_episodes_updated_at
      BEFORE UPDATE ON public.ceba_hive_episodes
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();

    DROP TRIGGER IF EXISTS update_ceba_sensor_devices_updated_at ON public.ceba_sensor_devices;
    CREATE TRIGGER update_ceba_sensor_devices_updated_at
      BEFORE UPDATE ON public.ceba_sensor_devices
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();

    DROP TRIGGER IF EXISTS update_ceba_kitchen_hooks_updated_at ON public.ceba_kitchen_hooks;
    CREATE TRIGGER update_ceba_kitchen_hooks_updated_at
      BEFORE UPDATE ON public.ceba_kitchen_hooks
      FOR EACH ROW
      EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;


-- ============================================================================
-- 9. Strict Per-User RLS, FORCE RLS, and Explicit Grants
-- ============================================================================

-- 9.1 public.ceba_shared_recipe_packs (public packs readable by authenticated,
--     only owner or sole verified admin may insert/update/delete)
ALTER TABLE public.ceba_shared_recipe_packs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_shared_recipe_packs FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_shared_recipe_packs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_shared_recipe_packs TO authenticated;
GRANT ALL ON public.ceba_shared_recipe_packs TO service_role;

DROP POLICY IF EXISTS "ceba_shared_recipe_packs_select" ON public.ceba_shared_recipe_packs;
CREATE POLICY "ceba_shared_recipe_packs_select"
  ON public.ceba_shared_recipe_packs
  FOR SELECT
  TO authenticated
  USING (
    is_public = true
    OR user_id = (SELECT auth.uid())
    OR (SELECT private.is_sole_verified_admin())
  );

DROP POLICY IF EXISTS "ceba_shared_recipe_packs_insert" ON public.ceba_shared_recipe_packs;
CREATE POLICY "ceba_shared_recipe_packs_insert"
  ON public.ceba_shared_recipe_packs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    OR (SELECT private.is_sole_verified_admin())
  );

DROP POLICY IF EXISTS "ceba_shared_recipe_packs_update" ON public.ceba_shared_recipe_packs;
CREATE POLICY "ceba_shared_recipe_packs_update"
  ON public.ceba_shared_recipe_packs
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT private.is_sole_verified_admin())
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    OR (SELECT private.is_sole_verified_admin())
  );

DROP POLICY IF EXISTS "ceba_shared_recipe_packs_delete" ON public.ceba_shared_recipe_packs;
CREATE POLICY "ceba_shared_recipe_packs_delete"
  ON public.ceba_shared_recipe_packs
  FOR DELETE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT private.is_sole_verified_admin())
  );

DROP POLICY IF EXISTS "ceba_shared_recipe_packs_service_role" ON public.ceba_shared_recipe_packs;
CREATE POLICY "ceba_shared_recipe_packs_service_role"
  ON public.ceba_shared_recipe_packs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.2 public.ceba_scheduled_jobs
ALTER TABLE public.ceba_scheduled_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_scheduled_jobs FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_scheduled_jobs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_scheduled_jobs TO authenticated;
GRANT ALL ON public.ceba_scheduled_jobs TO service_role;

DROP POLICY IF EXISTS "ceba_scheduled_jobs_user_or_admin" ON public.ceba_scheduled_jobs;
CREATE POLICY "ceba_scheduled_jobs_user_or_admin"
  ON public.ceba_scheduled_jobs
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()))
  WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()));

DROP POLICY IF EXISTS "ceba_scheduled_jobs_service_role" ON public.ceba_scheduled_jobs;
CREATE POLICY "ceba_scheduled_jobs_service_role"
  ON public.ceba_scheduled_jobs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.3 public.ceba_hive_episodes
ALTER TABLE public.ceba_hive_episodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_hive_episodes FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_hive_episodes FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_hive_episodes TO authenticated;
GRANT ALL ON public.ceba_hive_episodes TO service_role;

DROP POLICY IF EXISTS "ceba_hive_episodes_user_or_admin" ON public.ceba_hive_episodes;
CREATE POLICY "ceba_hive_episodes_user_or_admin"
  ON public.ceba_hive_episodes
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()))
  WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()));

DROP POLICY IF EXISTS "ceba_hive_episodes_service_role" ON public.ceba_hive_episodes;
CREATE POLICY "ceba_hive_episodes_service_role"
  ON public.ceba_hive_episodes
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.4 public.ceba_sensor_devices
ALTER TABLE public.ceba_sensor_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_sensor_devices FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_sensor_devices FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_sensor_devices TO authenticated;
GRANT ALL ON public.ceba_sensor_devices TO service_role;

DROP POLICY IF EXISTS "ceba_sensor_devices_user_or_admin" ON public.ceba_sensor_devices;
CREATE POLICY "ceba_sensor_devices_user_or_admin"
  ON public.ceba_sensor_devices
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()))
  WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()));

DROP POLICY IF EXISTS "ceba_sensor_devices_service_role" ON public.ceba_sensor_devices;
CREATE POLICY "ceba_sensor_devices_service_role"
  ON public.ceba_sensor_devices
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.5 public.ceba_sensor_readings
ALTER TABLE public.ceba_sensor_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_sensor_readings FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_sensor_readings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_sensor_readings TO authenticated;
GRANT ALL ON public.ceba_sensor_readings TO service_role;

DROP POLICY IF EXISTS "ceba_sensor_readings_user_or_admin" ON public.ceba_sensor_readings;
CREATE POLICY "ceba_sensor_readings_user_or_admin"
  ON public.ceba_sensor_readings
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()))
  WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()));

DROP POLICY IF EXISTS "ceba_sensor_readings_service_role" ON public.ceba_sensor_readings;
CREATE POLICY "ceba_sensor_readings_service_role"
  ON public.ceba_sensor_readings
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 9.6 public.ceba_kitchen_hooks
ALTER TABLE public.ceba_kitchen_hooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceba_kitchen_hooks FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ceba_kitchen_hooks FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceba_kitchen_hooks TO authenticated;
GRANT ALL ON public.ceba_kitchen_hooks TO service_role;

DROP POLICY IF EXISTS "ceba_kitchen_hooks_user_or_admin" ON public.ceba_kitchen_hooks;
CREATE POLICY "ceba_kitchen_hooks_user_or_admin"
  ON public.ceba_kitchen_hooks
  FOR ALL
  TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()))
  WITH CHECK (user_id = (SELECT auth.uid()) OR (SELECT private.is_sole_verified_admin()));

DROP POLICY IF EXISTS "ceba_kitchen_hooks_service_role" ON public.ceba_kitchen_hooks;
CREATE POLICY "ceba_kitchen_hooks_service_role"
  ON public.ceba_kitchen_hooks
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

NOTIFY pgrst, 'reload schema';

COMMIT;
