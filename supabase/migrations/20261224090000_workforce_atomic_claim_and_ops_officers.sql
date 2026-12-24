-- Atomic Field Ops claim RPC, allowlisted Field Officers table, and active farmer mid-task question routing.
-- Complements 20261224080000_ceba_workforce_tasks_and_memory_versions.sql.

CREATE TABLE IF NOT EXISTS public.ceba_field_officers (
    officer_id    TEXT PRIMARY KEY,
    user_id       TEXT UNIQUE,
    wa_id         TEXT UNIQUE,
    display_name  TEXT NOT NULL,
    region        TEXT NOT NULL DEFAULT 'Kibwezi / Makueni',
    active        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ceba_field_officers_active
    ON public.ceba_field_officers (active);

ALTER TABLE public.ceba_field_officers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ceba_field_officers_service_only ON public.ceba_field_officers;
CREATE POLICY ceba_field_officers_service_only
    ON public.ceba_field_officers
    FOR ALL
    TO service_role
    USING (TRUE)
    WITH CHECK (TRUE);

-- Tracks which workforce task is currently awaiting a farmer's mid-task WhatsApp reply
-- so plain-text or voice-note replies route straight back to the waiting coordinator.
CREATE TABLE IF NOT EXISTS public.ceba_active_workforce_questions (
    owner_farmer_id              TEXT PRIMARY KEY,
    task_id                      TEXT NOT NULL REFERENCES public.workforce_tasks(task_id) ON DELETE CASCADE,
    request_id                   TEXT NOT NULL,
    requested_spend_override_kes INTEGER CHECK (requested_spend_override_kes IS NULL OR requested_spend_override_kes >= 0),
    created_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.ceba_active_workforce_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ceba_active_workforce_questions_service_only ON public.ceba_active_workforce_questions;
CREATE POLICY ceba_active_workforce_questions_service_only
    ON public.ceba_active_workforce_questions
    FOR ALL
    TO service_role
    USING (TRUE)
    WITH CHECK (TRUE);

-- Atomic single-winner claim lock so two coordinators can never claim the same brief simultaneously.
CREATE OR REPLACE FUNCTION public.claim_workforce_task_atomic(
    p_task_id TEXT,
    p_officer_id TEXT
)
RETURNS SETOF public.workforce_tasks
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    UPDATE public.workforce_tasks
    SET assigned_officer_id = p_officer_id,
        updated_at = NOW()
    WHERE task_id = p_task_id
      AND status = 'working'
      AND assigned_officer_id IS NULL
      AND expires_at_utc > NOW()
    RETURNING *;
$$;

REVOKE ALL ON FUNCTION public.claim_workforce_task_atomic(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_workforce_task_atomic(TEXT, TEXT) TO service_role;
