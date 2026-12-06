-- =============================================================================
-- BeeYield Edge Sound Analysis v3: Ground-Truth Active Learning & Calibration
-- =============================================================================
-- 1. Ensures `public.sound_analyses` exists with full acoustic metadata columns
--    (hive_id, apiary_id, hive_type, subspecies, mic_placement, ambient weather,
--    baseline drift, calibrated model version, and physical verification status).
-- 2. Creates `public.acoustic_ground_truth_labels` linking each acoustic scan's
--    13-D DSP feature vector to verified physical inspection outcomes so verified
--    field recordings directly feed Leave-One-Hive-Out (LOHO) model retraining.
-- 3. Enforces strict per-user RLS with `(SELECT auth.uid())` initPlan caching.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.sound_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    device_id TEXT,
    hive_id UUID REFERENCES public.hives(id) ON DELETE SET NULL,
    apiary_id UUID REFERENCES public.apiaries(id) ON DELETE SET NULL,
    hive_label TEXT NOT NULL DEFAULT 'Hive',
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    duration_sec DOUBLE PRECISION NOT NULL DEFAULT 0,
    sample_rate INTEGER DEFAULT 22050,
    inference_mode TEXT DEFAULT 'conditioned-dsp-gaussian-v3',
    health_state TEXT NOT NULL DEFAULT 'Unknown',
    health_confidence DOUBLE PRECISION NOT NULL DEFAULT 0,
    piping_detected BOOLEAN NOT NULL DEFAULT FALSE,
    piping_confidence DOUBLE PRECISION NOT NULL DEFAULT 0,
    segments INTEGER NOT NULL DEFAULT 0,
    features JSONB DEFAULT '{}'::jsonb,
    disease_predictions JSONB DEFAULT '[]'::jsonb,
    ai_insights TEXT,
    notes TEXT,
    hive_type TEXT DEFAULT 'Langstroth',
    subspecies TEXT DEFAULT 'apis_mellifera_scutellata',
    mic_placement TEXT DEFAULT 'entrance',
    ambient_temp_c DOUBLE PRECISION,
    weather_summary TEXT,
    baseline_drift_score DOUBLE PRECISION,
    model_version TEXT DEFAULT '3.0.0',
    ground_truth_label TEXT,
    verified_by_inspection BOOLEAN NOT NULL DEFAULT FALSE,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.sound_analyses
    ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS sample_rate INTEGER DEFAULT 22050,
    ADD COLUMN IF NOT EXISTS inference_mode TEXT DEFAULT 'conditioned-dsp-gaussian-v3',
    ADD COLUMN IF NOT EXISTS hive_id UUID REFERENCES public.hives(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS apiary_id UUID REFERENCES public.apiaries(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS hive_type TEXT DEFAULT 'Langstroth',
    ADD COLUMN IF NOT EXISTS subspecies TEXT DEFAULT 'apis_mellifera_scutellata',
    ADD COLUMN IF NOT EXISTS mic_placement TEXT DEFAULT 'entrance',
    ADD COLUMN IF NOT EXISTS ambient_temp_c DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS weather_summary TEXT,
    ADD COLUMN IF NOT EXISTS baseline_drift_score DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS model_version TEXT DEFAULT '3.0.0',
    ADD COLUMN IF NOT EXISTS ground_truth_label TEXT,
    ADD COLUMN IF NOT EXISTS verified_by_inspection BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_sound_analyses_user_time
    ON public.sound_analyses (user_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_sound_analyses_hive_time
    ON public.sound_analyses (hive_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_sound_analyses_apiary_time
    ON public.sound_analyses (apiary_id, recorded_at DESC);

ALTER TABLE public.sound_analyses
    ALTER COLUMN user_id SET DEFAULT auth.uid();

CREATE OR REPLACE FUNCTION public.beeyield_autofill_sound_analysis_user_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
    IF NEW.user_id IS NULL THEN
        NEW.user_id := auth.uid();
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sound_analyses_autofill_user_id ON public.sound_analyses;
CREATE TRIGGER trg_sound_analyses_autofill_user_id
    BEFORE INSERT ON public.sound_analyses
    FOR EACH ROW
    EXECUTE FUNCTION public.beeyield_autofill_sound_analysis_user_id();

ALTER TABLE public.sound_analyses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sound_analyses_select_own" ON public.sound_analyses;
CREATE POLICY "sound_analyses_select_own" ON public.sound_analyses
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "sound_analyses_insert_own" ON public.sound_analyses;
CREATE POLICY "sound_analyses_insert_own" ON public.sound_analyses
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "sound_analyses_update_own" ON public.sound_analyses;
CREATE POLICY "sound_analyses_update_own" ON public.sound_analyses
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "sound_analyses_delete_own" ON public.sound_analyses;
CREATE POLICY "sound_analyses_delete_own" ON public.sound_analyses
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

-- =============================================================================
-- Ground-Truth Active Learning Labels (tied to physical hive inspections)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.acoustic_ground_truth_labels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    sound_analysis_id UUID REFERENCES public.sound_analyses(id) ON DELETE CASCADE,
    hive_id UUID REFERENCES public.hives(id) ON DELETE SET NULL,
    apiary_id UUID REFERENCES public.apiaries(id) ON DELETE SET NULL,
    hive_code TEXT NOT NULL,
    predicted_state TEXT NOT NULL,
    predicted_confidence DOUBLE PRECISION,
    verified_label TEXT NOT NULL CHECK (
        verified_label IN ('Healthy', 'Queenless', 'Swarming', 'Stressed', 'Noise_NonBee')
    ),
    queen_seen BOOLEAN,
    eggs_seen BOOLEAN,
    swarm_cells_seen BOOLEAN,
    pests_or_robbing_seen BOOLEAN,
    hive_type TEXT DEFAULT 'Langstroth',
    subspecies TEXT DEFAULT 'apis_mellifera_scutellata',
    mic_placement TEXT DEFAULT 'entrance',
    ambient_temp_c DOUBLE PRECISION,
    snr_db DOUBLE PRECISION,
    feature_vector DOUBLE PRECISION[] NOT NULL,
    osbh_ratio DOUBLE PRECISION,
    fundamental_hz DOUBLE PRECISION,
    model_version TEXT NOT NULL DEFAULT '3.0.0',
    triage_notes TEXT,
    consent_for_training BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.acoustic_ground_truth_labels IS
    'Verified physical-inspection ground-truth labels paired with 13-D gain-invariant acoustic feature vectors for Leave-One-Hive-Out (LOHO) retraining.';

CREATE INDEX IF NOT EXISTS idx_acoustic_gt_user_created
    ON public.acoustic_ground_truth_labels (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_acoustic_gt_hive_label
    ON public.acoustic_ground_truth_labels (hive_id, verified_label);
CREATE INDEX IF NOT EXISTS idx_acoustic_gt_sound_analysis
    ON public.acoustic_ground_truth_labels (sound_analysis_id);

ALTER TABLE public.acoustic_ground_truth_labels ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "acoustic_gt_select_own" ON public.acoustic_ground_truth_labels;
CREATE POLICY "acoustic_gt_select_own" ON public.acoustic_ground_truth_labels
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "acoustic_gt_insert_own" ON public.acoustic_ground_truth_labels;
CREATE POLICY "acoustic_gt_insert_own" ON public.acoustic_ground_truth_labels
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "acoustic_gt_update_own" ON public.acoustic_ground_truth_labels;
CREATE POLICY "acoustic_gt_update_own" ON public.acoustic_ground_truth_labels
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "acoustic_gt_delete_own" ON public.acoustic_ground_truth_labels;
CREATE POLICY "acoustic_gt_delete_own" ON public.acoustic_ground_truth_labels
    FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sound_analyses TO authenticated;
GRANT ALL ON public.sound_analyses TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.acoustic_ground_truth_labels TO authenticated;
GRANT ALL ON public.acoustic_ground_truth_labels TO service_role;
