-- ============================================================================
-- Migration: CEBA AI v2 — FrameSense v2 Columns, Extension Officer Assignments,
--            Swarm Ground Truth Events (Shadow Mode) & Constraint Widenings
-- Date: 2026-12-19
--
-- Scope (idempotent & order-independent):
--   1. Widen public.wa_message_dedup_message_type_check to allow 'document'.
--   2. Widen public.ceba_proactive_runs run_kind CHECK to include
--      'harvest_readiness' and 'media_diagnostic'.
--   3. In-place ALTER TABLE public.framesense_inspections (never recreate)
--      adding hive_uuid, farmer_id, wamid, optical_tier, overlay_storage_uri,
--      model_version, and shadow_mode.
--   4. Create public.extension_officer_assignments with strict RLS + indexes.
--   5. Create public.swarm_ground_truth_events with strict RLS + indexes.
--
-- Security Advisor Compliance:
--   - REVOKE ALL FROM PUBLIC, anon
--   - ENABLE ROW LEVEL SECURITY + FORCE ROW LEVEL SECURITY
--   - InitPlan-wrapped (SELECT auth.uid()) policies for authenticated
--   - Explicit service_role full-access policies
--   - Zero USING (true) / WITH CHECK (true) for anon or authenticated
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. Widen public.wa_message_dedup message_type CHECK to include 'document'
-- ============================================================================
DO $$
DECLARE
  v_constraint RECORD;
BEGIN
  IF to_regclass('public.wa_message_dedup') IS NOT NULL THEN
    FOR v_constraint IN
      SELECT c.conname
      FROM pg_constraint c
      JOIN pg_attribute a
        ON a.attrelid = c.conrelid
       AND a.attnum = ANY(c.conkey)
      WHERE c.conrelid = 'public.wa_message_dedup'::regclass
        AND c.contype = 'c'
        AND array_length(c.conkey, 1) = 1
        AND a.attname = 'message_type'
    LOOP
      EXECUTE format(
        'ALTER TABLE public.wa_message_dedup DROP CONSTRAINT IF EXISTS %I',
        v_constraint.conname
      );
    END LOOP;

    ALTER TABLE public.wa_message_dedup
      DROP CONSTRAINT IF EXISTS wa_message_dedup_message_type_check;
    ALTER TABLE public.wa_message_dedup
      ADD CONSTRAINT wa_message_dedup_message_type_check
      CHECK (
        message_type IN (
          'text',
          'audio',
          'image',
          'document',
          'interactive',
          'button',
          'location',
          'unknown'
        )
      );
  END IF;
END $$;

-- ============================================================================
-- 2. Widen public.ceba_proactive_runs run_kind CHECK
-- ============================================================================
DO $$
DECLARE
  v_constraint RECORD;
BEGIN
  IF to_regclass('public.ceba_proactive_runs') IS NOT NULL THEN
    FOR v_constraint IN
      SELECT c.conname
      FROM pg_constraint c
      JOIN pg_attribute a
        ON a.attrelid = c.conrelid
       AND a.attnum = ANY(c.conkey)
      WHERE c.conrelid = 'public.ceba_proactive_runs'::regclass
        AND c.contype = 'c'
        AND array_length(c.conkey, 1) = 1
        AND a.attname = 'run_kind'
    LOOP
      EXECUTE format(
        'ALTER TABLE public.ceba_proactive_runs DROP CONSTRAINT IF EXISTS %I',
        v_constraint.conname
      );
    END LOOP;

    ALTER TABLE public.ceba_proactive_runs
      DROP CONSTRAINT IF EXISTS ceba_proactive_runs_run_kind_check;
    ALTER TABLE public.ceba_proactive_runs
      ADD CONSTRAINT ceba_proactive_runs_run_kind_check
      CHECK (
        run_kind IN (
          'daily_briefing',
          'weather_alert',
          'forage_alert',
          'task_reminder',
          'recipe',
          'webhook_event',
          'harvest_readiness',
          'media_diagnostic'
        )
      );
  END IF;
END $$;

-- ============================================================================
-- 3. In-place ALTER TABLE public.framesense_inspections (do NOT recreate)
-- ============================================================================
DO $$
BEGIN
  IF to_regclass('public.framesense_inspections') IS NOT NULL THEN
    IF to_regclass('public.hives') IS NOT NULL THEN
      ALTER TABLE public.framesense_inspections
        ADD COLUMN IF NOT EXISTS hive_uuid UUID REFERENCES public.hives(id) ON DELETE SET NULL;
    ELSE
      ALTER TABLE public.framesense_inspections
        ADD COLUMN IF NOT EXISTS hive_uuid UUID;
    END IF;

    ALTER TABLE public.framesense_inspections
      ADD COLUMN IF NOT EXISTS farmer_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;
    ALTER TABLE public.framesense_inspections
      ADD COLUMN IF NOT EXISTS wamid TEXT;
    ALTER TABLE public.framesense_inspections
      ADD COLUMN IF NOT EXISTS optical_tier TEXT;
    ALTER TABLE public.framesense_inspections
      ADD COLUMN IF NOT EXISTS overlay_storage_uri TEXT;
    ALTER TABLE public.framesense_inspections
      ADD COLUMN IF NOT EXISTS model_version TEXT;
    ALTER TABLE public.framesense_inspections
      ADD COLUMN IF NOT EXISTS shadow_mode BOOLEAN NOT NULL DEFAULT true;

    CREATE INDEX IF NOT EXISTS idx_framesense_inspections_wamid
      ON public.framesense_inspections (wamid)
      WHERE wamid IS NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_framesense_inspections_hive_uuid
      ON public.framesense_inspections (hive_uuid)
      WHERE hive_uuid IS NOT NULL;
  END IF;
END $$;

-- ============================================================================
-- 4. public.extension_officer_assignments
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.extension_officer_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  officer_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  county TEXT NOT NULL CHECK (length(trim(county)) > 0),
  whatsapp_e164 TEXT NOT NULL CHECK (length(trim(whatsapp_e164)) > 0),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_extension_officer_assignments_county_active
  ON public.extension_officer_assignments (county, active);

CREATE INDEX IF NOT EXISTS idx_extension_officer_assignments_officer_user_id
  ON public.extension_officer_assignments (officer_user_id)
  WHERE officer_user_id IS NOT NULL;

ALTER TABLE public.extension_officer_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extension_officer_assignments FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.extension_officer_assignments FROM PUBLIC, anon;
GRANT SELECT ON public.extension_officer_assignments TO authenticated;
GRANT ALL ON public.extension_officer_assignments TO service_role;

DROP POLICY IF EXISTS "extension_officer_assignments_self_select" ON public.extension_officer_assignments;
CREATE POLICY "extension_officer_assignments_self_select"
  ON public.extension_officer_assignments
  FOR SELECT
  TO authenticated
  USING (officer_user_id = (SELECT auth.uid()) AND active = true);

DROP POLICY IF EXISTS "extension_officer_assignments_service_role" ON public.extension_officer_assignments;
CREATE POLICY "extension_officer_assignments_service_role"
  ON public.extension_officer_assignments
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ============================================================================
-- 5. public.swarm_ground_truth_events
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.swarm_ground_truth_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  farmer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hive_uuid UUID REFERENCES public.hives(id) ON DELETE SET NULL,
  hive_id TEXT NOT NULL,
  apiary_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('SWARM_REPRODUCTIVE', 'ABSCOND_STRESS')),
  p_swarm_reproductive DOUBLE PRECISION NOT NULL,
  p_abscond_stress DOUBLE PRECISION NOT NULL,
  p_nominal DOUBLE PRECISION NOT NULL,
  fused_prob DOUBLE PRECISION NOT NULL,
  shadow_mode BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'pending_officer_review' CHECK (
    status IN (
      'pending_officer_review',
      'approved_forwarded',
      'marked_false_positive',
      'farmer_confirmed',
      'expired'
    )
  ),
  officer_assignment_id UUID REFERENCES public.extension_officer_assignments(id) ON DELETE SET NULL,
  officer_notes TEXT,
  evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  forwarded_to_farmer_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_swarm_ground_truth_events_farmer_created
  ON public.swarm_ground_truth_events (farmer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_swarm_ground_truth_events_status_created
  ON public.swarm_ground_truth_events (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_swarm_ground_truth_events_officer_assignment
  ON public.swarm_ground_truth_events (officer_assignment_id)
  WHERE officer_assignment_id IS NOT NULL;

ALTER TABLE public.swarm_ground_truth_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.swarm_ground_truth_events FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.swarm_ground_truth_events FROM PUBLIC, anon;
GRANT SELECT, UPDATE ON public.swarm_ground_truth_events TO authenticated;
GRANT ALL ON public.swarm_ground_truth_events TO service_role;

DROP POLICY IF EXISTS "swarm_ground_truth_events_select" ON public.swarm_ground_truth_events;
CREATE POLICY "swarm_ground_truth_events_select"
  ON public.swarm_ground_truth_events
  FOR SELECT
  TO authenticated
  USING (
    farmer_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.extension_officer_assignments eoa
      WHERE eoa.id = officer_assignment_id
        AND eoa.active = true
        AND eoa.officer_user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "swarm_ground_truth_events_update" ON public.swarm_ground_truth_events;
CREATE POLICY "swarm_ground_truth_events_update"
  ON public.swarm_ground_truth_events
  FOR UPDATE
  TO authenticated
  USING (
    farmer_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.extension_officer_assignments eoa
      WHERE eoa.id = officer_assignment_id
        AND eoa.active = true
        AND eoa.officer_user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    farmer_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.extension_officer_assignments eoa
      WHERE eoa.id = officer_assignment_id
        AND eoa.active = true
        AND eoa.officer_user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "swarm_ground_truth_events_service_role" ON public.swarm_ground_truth_events;
CREATE POLICY "swarm_ground_truth_events_service_role"
  ON public.swarm_ground_truth_events
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

NOTIFY pgrst, 'reload schema';

COMMIT;
