-- ============================================================================
-- BeeYield AI Crawler Traffic & AI Answer-Engine Referral Telemetry
-- Supports `packages/api-contracts/src/admin-ai-traffic.ts` and
-- `/api/v1/admin/ai-traffic/{summary,supervisor-report}`
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ai_traffic_events (
    id                  BIGSERIAL PRIMARY KEY,
    event_kind          TEXT NOT NULL CHECK (event_kind IN ('crawler_hit', 'ai_referral', 'blocked_crawler')),
    bot_id              TEXT NULL,
    bot_name            TEXT NULL,
    vendor              TEXT NULL,
    policy_status       TEXT NULL CHECK (policy_status IS NULL OR policy_status IN ('allowed', 'blocked')),
    referrer_engine     TEXT NULL,
    referrer_host       TEXT NULL,
    path                TEXT NOT NULL CHECK (length(trim(path)) > 0),
    http_status         INTEGER NOT NULL DEFAULT 200 CHECK (http_status >= 100 AND http_status <= 599),
    content_signal      TEXT NOT NULL DEFAULT 'search=yes,ai-input=yes',
    source              TEXT NOT NULL DEFAULT 'client_beacon',
    user_agent_redacted TEXT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_traffic_events_created_kind
    ON public.ai_traffic_events (created_at DESC, event_kind);

CREATE INDEX IF NOT EXISTS idx_ai_traffic_events_bot_created
    ON public.ai_traffic_events (bot_name, created_at DESC)
    WHERE bot_name IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ai_traffic_events_referrer_created
    ON public.ai_traffic_events (referrer_engine, created_at DESC)
    WHERE referrer_engine IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ai_traffic_events_path_created
    ON public.ai_traffic_events (path, created_at DESC);

ALTER TABLE public.ai_traffic_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_traffic_events_service_only ON public.ai_traffic_events;
CREATE POLICY ai_traffic_events_service_only
    ON public.ai_traffic_events
    FOR ALL
    TO service_role
    USING (TRUE)
    WITH CHECK (TRUE);
