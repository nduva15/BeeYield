-- ============================================================================
-- Migration 007: CEBA AI JsonLogic Recipes & Trigger Ledger (CloudNativePG)
-- Target: PostgreSQL 16.4 (beeyield-pg / CloudNativePG)
--
-- Pure PostgreSQL DDL (zero Supabase auth.users FK or private.* references)
-- aligned 1:1 with `backend/app/db/models/ceba_recipes.py`.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 0. updated_at trigger helper
-- ============================================================================
CREATE OR REPLACE FUNCTION ceba_recipes_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. ceba_recipes
-- ============================================================================
CREATE TABLE IF NOT EXISTS ceba_recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL,
  user_id UUID NULL,
  hive_id TEXT NULL,
  slug TEXT NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT NULL,
  pack_code TEXT NULL,
  trigger_type TEXT NOT NULL DEFAULT 'fusion_telemetry'
    CONSTRAINT ceba_recipes_trigger_type_check
    CHECK (trigger_type IN (
      'fusion_telemetry',
      'webhook_event',
      'weather_threshold',
      'forage_dearth',
      'schedule',
      'spray_schedule',
      'iot_telemetry'
    )),
  rule_ast JSONB NOT NULL,
  natural_language_rule TEXT NULL,
  severity TEXT NOT NULL DEFAULT 'ADVISORY'
    CONSTRAINT ceba_recipes_severity_check
    CHECK (severity IN ('CRITICAL', 'HIGH', 'ADVISORY', 'MEDIUM', 'LOW')),
  action_type TEXT NOT NULL DEFAULT 'send_alert',
  action_template_en TEXT NOT NULL DEFAULT '',
  action_template_sw TEXT NULL,
  cooldown_minutes INTEGER NOT NULL DEFAULT 360
    CONSTRAINT ceba_recipes_cooldown_minutes_check
    CHECK (cooldown_minutes >= 0),
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ceba_recipes_farmer_enabled
  ON ceba_recipes (farmer_id, enabled);

CREATE INDEX IF NOT EXISTS idx_ceba_recipes_pack_code
  ON ceba_recipes (pack_code);

CREATE INDEX IF NOT EXISTS idx_ceba_recipes_hive_id
  ON ceba_recipes (hive_id);

DROP TRIGGER IF EXISTS trg_ceba_recipes_updated_at ON ceba_recipes;
CREATE TRIGGER trg_ceba_recipes_updated_at
  BEFORE UPDATE ON ceba_recipes
  FOR EACH ROW
  EXECUTE FUNCTION ceba_recipes_set_updated_at();

-- ============================================================================
-- 2. ceba_recipe_triggers
-- ============================================================================
CREATE TABLE IF NOT EXISTS ceba_recipe_triggers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipe_id UUID NOT NULL REFERENCES ceba_recipes(id) ON DELETE CASCADE,
  farmer_id UUID NOT NULL,
  hive_id TEXT NOT NULL,
  severity TEXT NOT NULL
    CONSTRAINT ceba_recipe_triggers_severity_check
    CHECK (severity IN ('CRITICAL', 'HIGH', 'ADVISORY', 'MEDIUM', 'LOW')),
  telemetry_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  alert_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  dispatched BOOLEAN NOT NULL DEFAULT false,
  dispatch_status TEXT NOT NULL DEFAULT 'pending'
    CONSTRAINT ceba_recipe_triggers_dispatch_status_check
    CHECK (dispatch_status IN (
      'pending',
      'dispatched',
      'suppressed_cooldown',
      'deferred_quiet_hours',
      'routed_shadow_mode',
      'no_verified_session',
      'tenant_mismatch',
      'send_failed'
    )),
  triggered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cooldown_until TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_ceba_recipe_triggers_recipe_hive_time
  ON ceba_recipe_triggers (recipe_id, hive_id, triggered_at DESC);

CREATE INDEX IF NOT EXISTS idx_ceba_recipe_triggers_farmer_hive_time
  ON ceba_recipe_triggers (farmer_id, hive_id, triggered_at DESC);

COMMIT;
