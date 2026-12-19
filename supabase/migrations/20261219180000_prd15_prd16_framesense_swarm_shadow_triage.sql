-- =============================================================================
-- PRD-15 & PRD-16 Unified Migration: FrameSense HD/3-Pass Telemetry,
-- Dual-Track Swarm vs. Absconding Fusion, Zero-Drift Acoustic Telemetry &
-- Fail-Closed Shadow Mode Governance
-- =============================================================================
-- Matches hive_id TEXT convention from:
--   - 20261209210000_prd07_multimodal_ai_tables.sql
--   - 20261209220000_framesense_longitudinal_and_pollination_certs.sql
-- Requires PostgreSQL 15+ (Supabase). Idempotent transactional DDL.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Extend public.framesense_inspections (PRD-15 HD / 3-Pass Telemetry)
-- -----------------------------------------------------------------------------
ALTER TABLE public.framesense_inspections
    ADD COLUMN IF NOT EXISTS resolution_mode TEXT CHECK (resolution_mode IN ('standard', 'hd')),
    ADD COLUMN IF NOT EXISTS pipeline_mode TEXT CHECK (pipeline_mode IN ('mode_a', 'mode_b')),
    ADD COLUMN IF NOT EXISTS target_status_json JSONB,
    ADD COLUMN IF NOT EXISTS image_width INT,
    ADD COLUMN IF NOT EXISTS image_height INT,
    ADD COLUMN IF NOT EXISTS overlay_storage_path TEXT,
    ADD COLUMN IF NOT EXISTS overlay_media_id TEXT,
    ADD COLUMN IF NOT EXISTS pass_timings_ms JSONB,
    ADD COLUMN IF NOT EXISTS inference_tier TEXT,
    ADD COLUMN IF NOT EXISTS visible_cells INT,
    ADD COLUMN IF NOT EXISTS bee_occluded_cells INT,
    ADD COLUMN IF NOT EXISTS total_frame_cells INT,
    ADD COLUMN IF NOT EXISTS bee_coverage_pct NUMERIC(5, 2),
    ADD COLUMN IF NOT EXISTS drone_brood_pct NUMERIC(5, 2),
    ADD COLUMN IF NOT EXISTS brood_solidity_pct NUMERIC(5, 2);

CREATE INDEX IF NOT EXISTS idx_framesense_overlay_media
    ON public.framesense_inspections (overlay_media_id)
    WHERE overlay_media_id IS NOT NULL;

-- -----------------------------------------------------------------------------
-- 2. Extend public.fusion_decisions (PRD-16 Dual-Track & Shadow Triage Fields)
-- -----------------------------------------------------------------------------
ALTER TABLE public.fusion_decisions
    ADD COLUMN IF NOT EXISTS bundle_id TEXT,
    ADD COLUMN IF NOT EXISTS alert_track TEXT,
    ADD COLUMN IF NOT EXISTS horizon_bucket TEXT,
    ADD COLUMN IF NOT EXISTS p_swarm_reproductive DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS p_abscond_stress DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS swarm_stage TEXT CHECK (swarm_stage IN ('none', 'watch', 'prepare', 'imminent', 'departed')),
    ADD COLUMN IF NOT EXISTS abscond_stage TEXT CHECK (abscond_stage IN ('none', 'watch', 'prepare', 'imminent', 'departed')),
    ADD COLUMN IF NOT EXISTS modality_llr_breakdown JSONB,
    ADD COLUMN IF NOT EXISTS shadow_mode BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS dispatched_tier TEXT CHECK (dispatched_tier IN ('none', 'field_officer', 'farmer')),
    ADD COLUMN IF NOT EXISTS farmer_verdict TEXT CHECK (farmer_verdict IN ('pending', 'swarm_confirmed', 'abscond_confirmed', 'confirmed', 'false_alarm', 'unsure')),
    ADD COLUMN IF NOT EXISTS verdict_source TEXT,
    ADD COLUMN IF NOT EXISTS verdict_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS captured_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS evaluated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS clock_skew_s DOUBLE PRECISION;

CREATE INDEX IF NOT EXISTS idx_fusion_decisions_track_shadow
    ON public.fusion_decisions (hive_id, alert_track, evaluated_at DESC)
    WHERE shadow_mode = TRUE;

-- -----------------------------------------------------------------------------
-- 3. New Table 1: public.hive_acoustic_telemetry (Zero-Drift Hardware Clock)
--    Zero generated-column cross-references (PostgreSQL 15+ requirement).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hive_acoustic_telemetry (
    telemetry_id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    hive_id             TEXT NOT NULL,
    apiary_id           TEXT NOT NULL,
    gateway_id          TEXT,
    seq_num             BIGINT NOT NULL,
    device_rtc_utc      TIMESTAMPTZ NOT NULL,
    gateway_rx_utc      TIMESTAMPTZ NOT NULL,
    upload_latency_ms   BIGINT GENERATED ALWAYS AS (
        (EXTRACT(EPOCH FROM (gateway_rx_utc - device_rtc_utc)) * 1000.0)::BIGINT
    ) STORED,
    sync_beacon_rx_utc  TIMESTAMPTZ,
    sync_device_rtc_utc TIMESTAMPTZ,
    CONSTRAINT chk_sync_beacon_pair CHECK (
        (sync_beacon_rx_utc IS NULL) = (sync_device_rtc_utc IS NULL)
    ),
    clock_offset_ms     BIGINT GENERATED ALWAYS AS (
        CASE
            WHEN sync_beacon_rx_utc IS NULL THEN NULL
            ELSE (EXTRACT(EPOCH FROM (sync_beacon_rx_utc - sync_device_rtc_utc)) * 1000.0)::BIGINT
        END
    ) STORED,
    clock_drift_flag    BOOLEAN GENERATED ALWAYS AS (
        sync_beacon_rx_utc IS NULL
        OR sync_device_rtc_utc IS NULL
        OR ABS(EXTRACT(EPOCH FROM (sync_beacon_rx_utc - sync_device_rtc_utc)) * 1000.0) > 500.0
    ) STORED,
    time_sync_source    TEXT NOT NULL CHECK (time_sync_source IN ('gnss_pps', 'ntp', 'manual', 'unsynced')),
    sample_rate_hz      INTEGER NOT NULL CHECK (sample_rate_hz IN (4000, 8000, 16000)),
    window_sec          REAL NOT NULL CHECK (window_sec > 0 AND window_sec <= 60),
    escalated_mode      BOOLEAN NOT NULL DEFAULT FALSE,
    ambient_temp_c      REAL,
    brood_temp_c        REAL,
    battery_mv          INTEGER,
    snr_db              REAL NOT NULL,
    spectral_flatness   REAL NOT NULL CHECK (spectral_flatness >= 0.0 AND spectral_flatness <= 1.0),
    hnr_db              REAL NOT NULL,
    clipping_ratio      REAL NOT NULL CHECK (clipping_ratio >= 0.0 AND clipping_ratio <= 1.0),
    cicada_ratio        REAL,
    vad_state           TEXT NOT NULL CHECK (vad_state IN ('colony_active', 'deadout_empty', 'external_noise')),
    band_energies_json  JSONB NOT NULL DEFAULT '{}'::jsonb,
    piping_json         JSONB NOT NULL DEFAULT '{}'::jsonb,
    mel40_pcen_q16      SMALLINT[],
    mfcc_delta_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
    opus_object_uri     TEXT,
    model_probs_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    model_version       TEXT NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (hive_id, device_rtc_utc, seq_num)
);

CREATE INDEX IF NOT EXISTS idx_hat_hive_rtc
    ON public.hive_acoustic_telemetry (hive_id, device_rtc_utc DESC);
CREATE INDEX IF NOT EXISTS idx_hat_apiary_drift
    ON public.hive_acoustic_telemetry (apiary_id, clock_drift_flag)
    WHERE clock_drift_flag = TRUE;
CREATE INDEX IF NOT EXISTS idx_hat_user_created
    ON public.hive_acoustic_telemetry (user_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. New Table 2: public.hive_acoustic_baselines (Dual-Timescale EWMA + CUSUM)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hive_acoustic_baselines (
    hive_id                 TEXT PRIMARY KEY,
    user_id                 UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    apiary_id               TEXT NOT NULL,
    fast_ewma_alpha         REAL NOT NULL DEFAULT 0.05,
    temp_bin_width_c        REAL NOT NULL DEFAULT 5.0,
    buckets_json            JSONB NOT NULL DEFAULT '{}'::jsonb,
    cusum_state_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
    theil_sen_slopes_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    propolis_hf_history     JSONB NOT NULL DEFAULT '[]'::jsonb,
    propolis_occlusion_flag BOOLEAN NOT NULL DEFAULT FALSE,
    consecutive_drift_wins  INTEGER NOT NULL DEFAULT 0,
    last_observed_utc       TIMESTAMPTZ,
    version                 INT NOT NULL DEFAULT 1,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hab_user
    ON public.hive_acoustic_baselines (user_id);
CREATE INDEX IF NOT EXISTS idx_hab_apiary
    ON public.hive_acoustic_baselines (apiary_id);

-- -----------------------------------------------------------------------------
-- 5. New Table 3: public.hive_fusion_state (4 Queen Anchors + Cached Modalities)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hive_fusion_state (
    hive_id                         TEXT PRIMARY KEY,
    user_id                         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    apiary_id                       TEXT NOT NULL,
    consecutive_piping_windows      INTEGER NOT NULL DEFAULT 0,
    queenless_roaring_hours         DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    low_ti_hours                    DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    absconding_agitation_hours      DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    consecutive_varroa_alerts       INTEGER NOT NULL DEFAULT 0,
    last_eval_at                    TIMESTAMPTZ,
    -- All 4 asymmetric visual queen memory anchors
    last_queen_confirmed_at         TIMESTAMPTZ,
    last_queen_cell_at              TIMESTAMPTZ,
    recent_queen_cell_count         INTEGER NOT NULL DEFAULT 0,
    recent_queen_cell_quality       DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    -- Cached latest modality snapshots for cross-cycle temporal decay
    cached_acoustic_json            JSONB NOT NULL DEFAULT '{}'::jsonb,
    cached_vision_json              JSONB NOT NULL DEFAULT '{}'::jsonb,
    cached_plip_weight_json         JSONB NOT NULL DEFAULT '{}'::jsonb,
    cached_apisense_env_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
    cached_entrance_json            JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- Dual-track latest posteriors & stages
    p_swarm_reproductive            DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    p_abscond_stress                DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    swarm_stage                     TEXT NOT NULL DEFAULT 'none'
        CHECK (swarm_stage IN ('none', 'watch', 'prepare', 'imminent', 'departed')),
    abscond_stage                   TEXT NOT NULL DEFAULT 'none'
        CHECK (abscond_stage IN ('none', 'watch', 'prepare', 'imminent', 'departed')),
    thermal_mode                    TEXT NOT NULL DEFAULT 'NOMINAL',
    propolis_occlusion_suspected    BOOLEAN NOT NULL DEFAULT FALSE,
    last_sms_by_status_json         JSONB NOT NULL DEFAULT '{}'::jsonb,
    version                         INT NOT NULL DEFAULT 1,
    updated_at                      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_hfs_user_stage
    ON public.hive_fusion_state (user_id, swarm_stage, abscond_stage);
CREATE INDEX IF NOT EXISTS idx_hfs_apiary
    ON public.hive_fusion_state (apiary_id);

-- -----------------------------------------------------------------------------
-- 6. New Table 4: public.colony_event_logs (Ground-Truth Inspections & Events)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.colony_event_logs (
    event_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    hive_id                 TEXT NOT NULL,
    apiary_id               TEXT NOT NULL,
    event_type              TEXT NOT NULL CHECK (event_type IN (
        'weekly_inspection', 'queen_cells', 'split_performed',
        'swarm_departed', 'absconding_event', 'queen_seen', 'treatment_applied'
    )),
    absconding_trigger      TEXT CHECK (absconding_trigger IN (
        'dearth', 'water_deficit', 'ants', 'shb', 'honey_badger',
        'wasp_hornet', 'heat_stress', 'pesticide', 'disturbance_inspection', 'unknown'
    )),
    queen_cell_count        INTEGER,
    swarm_cells_charged     BOOLEAN,
    liebefeld_brood_pct     REAL,
    liebefeld_nectar_pct    REAL,
    liebefeld_bee_cov_pct   REAL,
    capture_channel         TEXT NOT NULL CHECK (capture_channel IN (
        'whatsapp_button', 'whatsapp_voice', 'mobile_app', 'field_officer_sheet'
    )),
    source_media_uri        TEXT,
    observed_at             TIMESTAMPTZ NOT NULL,
    recorded_by             UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    notes                   TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_abscond_trigger_req CHECK (
        event_type <> 'absconding_event' OR absconding_trigger IS NOT NULL
    )
);

CREATE INDEX IF NOT EXISTS idx_cel_hive_obs
    ON public.colony_event_logs (hive_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_cel_type_apiary
    ON public.colony_event_logs (apiary_id, event_type, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_cel_user_obs
    ON public.colony_event_logs (user_id, observed_at DESC);

-- -----------------------------------------------------------------------------
-- 7. New Table 5: public.triage_active_learning_queue
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.triage_active_learning_queue (
    queue_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    hive_id                 TEXT NOT NULL,
    apiary_id               TEXT NOT NULL,
    source_modality         TEXT NOT NULL CHECK (source_modality IN (
        'acoustic', 'vision', 'fusion_disagreement', 'shadow_officer_review'
    )),
    predicted_track         TEXT NOT NULL CHECK (predicted_track IN (
        'swarm_reproductive', 'abscond_stress', 'queenless', 'robbing', 'uncertain'
    )),
    predicted_prob          DOUBLE PRECISION NOT NULL CHECK (predicted_prob >= 0.0 AND predicted_prob <= 1.0),
    disagreement_score      DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    conformal_set_size      SMALLINT,
    evidence_uris_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
    verification_status     TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN (
        'pending', 'swarm_confirmed', 'absconding_confirmed', 'false_alarm', 'unsure', 'expired'
    )),
    verified_label          TEXT,
    verified_by_role        TEXT CHECK (verified_by_role IN ('farmer', 'field_officer', 'admin')),
    verified_at             TIMESTAMPTZ,
    whatsapp_msg_id         TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_talq_status_created
    ON public.triage_active_learning_queue (verification_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_talq_user_hive
    ON public.triage_active_learning_queue (user_id, hive_id);

-- -----------------------------------------------------------------------------
-- 8. New Table 6: public.shadow_release_gate_runs (Immutable Governance Audit)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shadow_release_gate_runs (
    run_id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    cohort_label                TEXT NOT NULL,
    num_hives                   INTEGER NOT NULL,
    num_apiaries                INTEGER NOT NULL CHECK (num_apiaries >= 2),
    window_start_utc            TIMESTAMPTZ NOT NULL,
    window_end_utc              TIMESTAMPTZ NOT NULL,
    roc_auc_7d                  DOUBLE PRECISION,
    roc_auc_14d                 DOUBLE PRECISION,
    lead_5_7d_recall            DOUBLE PRECISION,
    swarm_vs_abscond_f1         DOUBLE PRECISION,
    track_confusion_rate        DOUBLE PRECISION,
    false_alarms_per_hive_mo    DOUBLE PRECISION,
    critical_sms_fa_per_hive_mo DOUBLE PRECISION,
    ece_10bin                   DOUBLE PRECISION,
    brier_pre                   DOUBLE PRECISION,
    brier_post                  DOUBLE PRECISION,
    stats_payload_json          JSONB NOT NULL DEFAULT '{}'::jsonb,
    gate_passed                 BOOLEAN NOT NULL,
    recommended_rollout_mode    TEXT NOT NULL DEFAULT 'shadow_field_officer' CHECK (recommended_rollout_mode IN (
        'shadow_field_officer', 'pilot_opt_in', 'production_farmer_sms'
    )),
    evaluated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_srgr_passed_time
    ON public.shadow_release_gate_runs (gate_passed, evaluated_at DESC);
CREATE INDEX IF NOT EXISTS idx_srgr_user_eval
    ON public.shadow_release_gate_runs (user_id, evaluated_at DESC);

-- -----------------------------------------------------------------------------
-- 9. New Table 7: public.alert_rollout_policies (Governance — Read-Only to Users)
--    user_id is nullable to support global default policy rows.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.alert_rollout_policies (
    policy_id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    apiary_id               TEXT,
    track                   TEXT NOT NULL CHECK (track IN ('swarm_reproductive', 'abscond_stress')),
    rollout_mode            TEXT NOT NULL DEFAULT 'shadow_field_officer' CHECK (rollout_mode IN (
        'shadow_field_officer', 'pilot_opt_in', 'production_farmer_sms'
    )),
    min_lead_recall_gate    DOUBLE PRECISION NOT NULL DEFAULT 0.70,
    max_fa_per_hive_mo_gate DOUBLE PRECISION NOT NULL DEFAULT 1.00,
    max_ece_10bin_gate      DOUBLE PRECISION NOT NULL DEFAULT 0.04,
    promoted_by_admin_id    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    promoted_gate_run_id    UUID REFERENCES public.shadow_release_gate_runs(run_id) ON DELETE SET NULL,
    promotion_reason        TEXT,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (apiary_id, track)
);

CREATE INDEX IF NOT EXISTS idx_arp_user_track
    ON public.alert_rollout_policies (user_id, track);

-- -----------------------------------------------------------------------------
-- 10. Strict Row-Level Security (ENABLE + FORCE) & Least-Privilege Grants
-- -----------------------------------------------------------------------------

-- Group A: 5 farmer-owned mutable operational tables
-- Single non-overlapping FOR ALL owner policy + full service_role access.
REVOKE ALL ON public.hive_acoustic_telemetry FROM PUBLIC, anon;
REVOKE ALL ON public.hive_acoustic_baselines FROM PUBLIC, anon;
REVOKE ALL ON public.hive_fusion_state FROM PUBLIC, anon;
REVOKE ALL ON public.colony_event_logs FROM PUBLIC, anon;
REVOKE ALL ON public.triage_active_learning_queue FROM PUBLIC, anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.hive_acoustic_telemetry TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hive_acoustic_baselines TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hive_fusion_state TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.colony_event_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.triage_active_learning_queue TO authenticated;

GRANT ALL ON public.hive_acoustic_telemetry TO service_role;
GRANT ALL ON public.hive_acoustic_baselines TO service_role;
GRANT ALL ON public.hive_fusion_state TO service_role;
GRANT ALL ON public.colony_event_logs TO service_role;
GRANT ALL ON public.triage_active_learning_queue TO service_role;

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'hive_acoustic_telemetry',
        'hive_acoustic_baselines',
        'hive_fusion_state',
        'colony_event_logs',
        'triage_active_learning_queue'
    ] LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
        EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', tbl);
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_owner_all', tbl);
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_service_all', tbl);
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);',
            tbl || '_owner_all', tbl
        );
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
            tbl || '_service_all', tbl
        );
    END LOOP;
END $$;

-- Group B: 2 governance tables (ZERO authenticated writes — prevents P0 self-promotion!)
REVOKE ALL ON public.alert_rollout_policies FROM PUBLIC, anon;
REVOKE ALL ON public.shadow_release_gate_runs FROM PUBLIC, anon;

REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.alert_rollout_policies FROM authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.shadow_release_gate_runs FROM authenticated;

GRANT SELECT ON public.alert_rollout_policies TO authenticated;
GRANT SELECT ON public.shadow_release_gate_runs TO authenticated;

GRANT ALL ON public.alert_rollout_policies TO service_role;
GRANT ALL ON public.shadow_release_gate_runs TO service_role;

ALTER TABLE public.alert_rollout_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_rollout_policies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS alert_rollout_policies_auth_select ON public.alert_rollout_policies;
DROP POLICY IF EXISTS alert_rollout_policies_service_all ON public.alert_rollout_policies;
CREATE POLICY alert_rollout_policies_auth_select
    ON public.alert_rollout_policies
    FOR SELECT TO authenticated
    USING (user_id IS NULL OR (SELECT auth.uid()) = user_id);
CREATE POLICY alert_rollout_policies_service_all
    ON public.alert_rollout_policies
    FOR ALL TO service_role
    USING (true) WITH CHECK (true);

ALTER TABLE public.shadow_release_gate_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shadow_release_gate_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS shadow_release_gate_runs_auth_select ON public.shadow_release_gate_runs;
DROP POLICY IF EXISTS shadow_release_gate_runs_service_all ON public.shadow_release_gate_runs;
CREATE POLICY shadow_release_gate_runs_auth_select
    ON public.shadow_release_gate_runs
    FOR SELECT TO authenticated
    USING ((SELECT auth.uid()) = user_id);
CREATE POLICY shadow_release_gate_runs_service_all
    ON public.shadow_release_gate_runs
    FOR ALL TO service_role
    USING (true) WITH CHECK (true);

COMMIT;
