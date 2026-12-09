-- BeeYield UbiLab-Style Field Validation & Hive-Air Disease Tracking Schema
-- Implements:
--   1. public.field_studies           (Experiment Store: structured scientific protocols)
--   2. public.vision_ground_truth     (Verified lab/inspection labels strictly separated from model outputs)
--   3. public.hive_air_disease_alerts (Chalkbrood & Nosema 7-day rolling risk & recovery tracking)

CREATE TABLE IF NOT EXISTS public.field_studies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT,
    protocol_version TEXT NOT NULL DEFAULT '1.0',
    modalities TEXT[] NOT NULL DEFAULT ARRAY['vision', 'acoustic', 'hive_air'],
    target_conditions TEXT[] NOT NULL DEFAULT ARRAY['varroa_mite', 'chalkbrood', 'nosema', 'queenless'],
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vision_ground_truth (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    study_id UUID REFERENCES public.field_studies(id) ON DELETE SET NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    apiary_id UUID,
    hive_id TEXT NOT NULL,
    image_url TEXT NOT NULL,
    -- Ground truth MUST come from independent inspection/lab diagnostics, never model predictions
    verified_label TEXT NOT NULL,
    verification_method TEXT NOT NULL CHECK (
        verification_method IN ('300_bee_wash', 'qpcr', 'microscopy', 'frame_inspection', 'expert_review')
    ),
    varroa_mites_per_100_bees DOUBLE PRECISION,
    subspecies TEXT DEFAULT 'apis_mellifera_scutellata',
    hive_box_type TEXT DEFAULT 'langstroth',
    -- Automated Sanitizer / QC metrics
    blur_score DOUBLE PRECISION,
    qc_passed BOOLEAN NOT NULL DEFAULT false,
    qc_reject_reason TEXT,
    -- Hive-disjoint split assignment (populated by sanitize_and_split.py)
    split_assignment TEXT CHECK (split_assignment IN ('train', 'val', 'test')),
    -- Model shadow prediction for error analysis (never used as training label)
    model_predicted_label TEXT,
    model_calibrated_confidence DOUBLE PRECISION,
    model_uncertain BOOLEAN DEFAULT false,
    notes TEXT,
    captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.hive_air_disease_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    hive_id TEXT NOT NULL,
    disease_type TEXT NOT NULL CHECK (disease_type IN ('chalkbrood', 'nosema')),
    risk_score DOUBLE PRECISION NOT NULL CHECK (risk_score >= 0 AND risk_score <= 1),
    trajectory_state TEXT NOT NULL CHECK (
        trajectory_state IN (
            'HEALTHY_BASELINE',
            'WATCH_EARLY_EXPOSURE',
            'ESCALATING_ALERT',
            'RECOVERING',
            'CONFIRMED_RECOVERY'
        )
    ),
    temp_p10_c DOUBLE PRECISION,
    humidity_p90_pct DOUBLE PRECISION,
    voc_z_score DOUBLE PRECISION,
    gas_resistance_z_score DOUBLE PRECISION,
    colony_strength_factor DOUBLE PRECISION,
    lab_confirmation_status TEXT CHECK (
        lab_confirmation_status IN ('pending', 'confirmed_positive', 'confirmed_negative', 'recovered_below_loq')
    ),
    recorded_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for fast hive-disjoint dataset queries & 7-day trajectory lookups
CREATE INDEX IF NOT EXISTS idx_vision_gt_hive ON public.vision_ground_truth (hive_id, qc_passed);
CREATE INDEX IF NOT EXISTS idx_vision_gt_user ON public.vision_ground_truth (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vision_gt_study ON public.vision_ground_truth (study_id);
CREATE INDEX IF NOT EXISTS idx_hive_air_alerts_hive_date ON public.hive_air_disease_alerts (hive_id, disease_type, recorded_date DESC);

-- Enable RLS
ALTER TABLE public.field_studies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vision_ground_truth ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hive_air_disease_alerts ENABLE ROW LEVEL SECURITY;

-- Policies: field_studies readable by authenticated users, writable by service_role
DROP POLICY IF EXISTS "field_studies_select_auth" ON public.field_studies;
CREATE POLICY "field_studies_select_auth" ON public.field_studies
    FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "field_studies_service_all" ON public.field_studies;
CREATE POLICY "field_studies_service_all" ON public.field_studies
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Policies: vision_ground_truth scoped to owning user + service_role
DROP POLICY IF EXISTS "vision_gt_own_select" ON public.vision_ground_truth;
CREATE POLICY "vision_gt_own_select" ON public.vision_ground_truth
    FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "vision_gt_own_insert" ON public.vision_ground_truth;
CREATE POLICY "vision_gt_own_insert" ON public.vision_ground_truth
    FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "vision_gt_service_all" ON public.vision_ground_truth;
CREATE POLICY "vision_gt_service_all" ON public.vision_ground_truth
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Policies: hive_air_disease_alerts scoped to owning user + service_role
DROP POLICY IF EXISTS "hive_air_alerts_own_select" ON public.hive_air_disease_alerts;
CREATE POLICY "hive_air_alerts_own_select" ON public.hive_air_disease_alerts
    FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "hive_air_alerts_own_insert" ON public.hive_air_disease_alerts;
CREATE POLICY "hive_air_alerts_own_insert" ON public.hive_air_disease_alerts
    FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "hive_air_alerts_service_all" ON public.hive_air_disease_alerts;
CREATE POLICY "hive_air_alerts_service_all" ON public.hive_air_disease_alerts
    FOR ALL TO service_role USING (true) WITH CHECK (true);
