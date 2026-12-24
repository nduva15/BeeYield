-- Dream-style CEBA Field Workforce MCP task store & staged Memory Versions
-- Supports MCP 2026-07-28 Tasks lifecycle (working -> input_required -> completed|failed|cancelled)
-- and versioned nightly "Dreaming" memory consolidation snapshots.

CREATE TABLE IF NOT EXISTS public.workforce_tasks (
    task_id              TEXT PRIMARY KEY,               -- high-entropy capability token (tsk_...)
    owner_farmer_id      TEXT NOT NULL,
    task_type            TEXT NOT NULL CHECK (task_type IN ('phone_call', 'field_visit', 'supplier_quote', 'spray_verify')),
    status               TEXT NOT NULL DEFAULT 'working' CHECK (status IN ('working', 'input_required', 'completed', 'failed', 'cancelled')),
    -- Privacy-scoped brief shown to human operator (NEVER includes raw private chat history)
    brief_json           JSONB NOT NULL,
    spend_limit_kes      INTEGER NOT NULL DEFAULT 0 CHECK (spend_limit_kes >= 0),
    assigned_officer_id  TEXT,
    -- Mid-task clarification loop (MCP Tasks inputRequests / inputResponses)
    input_requests_json  JSONB NOT NULL DEFAULT '[]'::jsonb,
    input_responses_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- Structured result returned to CEBA AI on completion
    result_json          JSONB,
    cancel_reason        TEXT,
    expires_at_utc       TIMESTAMPTZ NOT NULL,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workforce_tasks_owner_status
    ON public.workforce_tasks (owner_farmer_id, status);

CREATE INDEX IF NOT EXISTS idx_workforce_tasks_expires_at
    ON public.workforce_tasks (expires_at_utc);

ALTER TABLE public.workforce_tasks ENABLE ROW LEVEL SECURITY;

-- Service role full access; authenticated users see only their own tasks
DROP POLICY IF EXISTS workforce_tasks_owner_read ON public.workforce_tasks;
CREATE POLICY workforce_tasks_owner_read
    ON public.workforce_tasks
    FOR SELECT
    TO authenticated
    USING (auth.uid()::text = owner_farmer_id);

-- Versioned snapshots written by the 02:00 EAT "Dreaming" memory consolidator
CREATE TABLE IF NOT EXISTS public.ceba_memory_versions (
    version_id           TEXT PRIMARY KEY,
    owner_farmer_id      TEXT NOT NULL,
    version_number       INTEGER NOT NULL,
    consolidation_date   DATE NOT NULL,
    facts_json           JSONB NOT NULL DEFAULT '[]'::jsonb,
    contradictions_json  JSONB NOT NULL DEFAULT '[]'::jsonb,
    morning_brief_en     TEXT NOT NULL DEFAULT '',
    morning_brief_sw     TEXT NOT NULL DEFAULT '',
    source_counts_json   JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (owner_farmer_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_ceba_memory_versions_owner_date
    ON public.ceba_memory_versions (owner_farmer_id, consolidation_date DESC);

ALTER TABLE public.ceba_memory_versions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ceba_memory_versions_owner_read ON public.ceba_memory_versions;
CREATE POLICY ceba_memory_versions_owner_read
    ON public.ceba_memory_versions
    FOR SELECT
    TO authenticated
    USING (auth.uid()::text = owner_farmer_id);
