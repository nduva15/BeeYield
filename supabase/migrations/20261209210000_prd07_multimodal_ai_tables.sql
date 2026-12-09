-- PRD-07 (BY-SW-AI-v3.0): Core Multimodal AI, Fusion, Active Learning & Copilot Tables
-- Idempotent migration with Row-Level Security (RLS) and time-series indexes.

CREATE TABLE IF NOT EXISTS public.ai_inference_events (
    event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    hive_id TEXT NOT NULL,
    apiary_id TEXT,
    modality TEXT NOT NULL CHECK (modality IN ('vision', 'sound', 'thermal', 'weight')),
    model_sha256 TEXT,
    quality_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    calibrated_probs_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    evidence_asset_uri TEXT,
    captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_inference_events_hive_time
    ON public.ai_inference_events (hive_id, captured_at DESC);

CREATE TABLE IF NOT EXISTS public.fusion_decisions (
    decision_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    hive_id TEXT NOT NULL,
    status TEXT NOT NULL,
    severity TEXT NOT NULL,
    fused_prob DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    active_modalities TEXT[] NOT NULL DEFAULT '{}',
    disagreement_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    corroborated BOOLEAN NOT NULL DEFAULT false,
    sms_dispatched BOOLEAN NOT NULL DEFAULT false,
    evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    clinical_disclosure TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fusion_decisions_hive_time
    ON public.fusion_decisions (hive_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.hive_persistence_state (
    hive_id TEXT PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    fusion_state_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    acoustic_baseline_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    thermal_mode TEXT NOT NULL DEFAULT 'NOMINAL',
    propolis_occlusion_suspected BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.active_learning_samples (
    sample_id TEXT PRIMARY KEY,
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    hive_id TEXT NOT NULL,
    apiary_id TEXT,
    hive_type TEXT,
    lighting_bucket TEXT,
    source TEXT NOT NULL,
    predicted_label TEXT NOT NULL,
    fused_probability DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    disagreement_score DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    evidence_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    verification_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (verification_status IN ('pending', 'confirmed', 'false_alarm', 'unsure', 'farmer_verified')),
    verified_label TEXT,
    alcohol_wash_mites_per_100 DOUBLE PRECISION,
    farmer_notes TEXT,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_active_learning_samples_status
    ON public.active_learning_samples (verification_status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.copilot_analysis_logs (
    log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    hive_id TEXT,
    language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en', 'sw')),
    prompt_intent TEXT NOT NULL,
    retrieved_snapshot_ids TEXT[] NOT NULL DEFAULT '{}',
    generated_response TEXT NOT NULL,
    citation_check_passed BOOLEAN NOT NULL DEFAULT true,
    helpful_rating SMALLINT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable Row-Level Security on all 5 PRD-07 tables
ALTER TABLE public.ai_inference_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fusion_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hive_persistence_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.active_learning_samples ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.copilot_analysis_logs ENABLE ROW LEVEL SECURITY;

-- Owner-scoped read/write policies (service_role bypasses RLS automatically)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'ai_inference_events' AND policyname = 'Users manage own ai_inference_events') THEN
        CREATE POLICY "Users manage own ai_inference_events" ON public.ai_inference_events
            FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'fusion_decisions' AND policyname = 'Users manage own fusion_decisions') THEN
        CREATE POLICY "Users manage own fusion_decisions" ON public.fusion_decisions
            FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'hive_persistence_state' AND policyname = 'Users manage own hive_persistence_state') THEN
        CREATE POLICY "Users manage own hive_persistence_state" ON public.hive_persistence_state
            FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'active_learning_samples' AND policyname = 'Users manage own active_learning_samples') THEN
        CREATE POLICY "Users manage own active_learning_samples" ON public.active_learning_samples
            FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'copilot_analysis_logs' AND policyname = 'Users manage own copilot_analysis_logs') THEN
        CREATE POLICY "Users manage own copilot_analysis_logs" ON public.copilot_analysis_logs
            FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
    END IF;
END $$;
