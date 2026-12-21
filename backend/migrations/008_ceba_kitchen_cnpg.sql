-- ============================================================================
-- Migration 008: CEBA Kitchen External Telemetry & Crop-Spray Schema (CloudNativePG)
-- Target: PostgreSQL 16.4 (beeyield-pg / CloudNativePG)
--
-- Aligned 1:1 with `sql/ceba_kitchen.sql` and `backend/app/db/models/ceba_kitchen.py`.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS kitchen_api_keys (
    key_id            TEXT PRIMARY KEY,
    owner_farmer_id   TEXT NOT NULL CHECK (length(trim(owner_farmer_id)) > 0),
    label             TEXT NOT NULL CHECK (length(trim(label)) > 0),
    key_hash_sha256   TEXT UNIQUE NOT NULL CHECK (length(trim(key_hash_sha256)) = 64),
    hmac_secret       TEXT NOT NULL CHECK (length(trim(hmac_secret)) > 0),
    allowed_scopes    TEXT[] NOT NULL DEFAULT ARRAY['ingest:telemetry']::TEXT[],
    enabled           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_api_keys_active_hash
    ON kitchen_api_keys (key_hash_sha256)
    WHERE enabled = TRUE;

CREATE INDEX IF NOT EXISTS idx_kitchen_api_keys_owner
    ON kitchen_api_keys (owner_farmer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS kitchen_devices (
    device_id         TEXT PRIMARY KEY CHECK (length(trim(device_id)) > 0),
    owner_farmer_id   TEXT NOT NULL CHECK (length(trim(owner_farmer_id)) > 0),
    device_type       TEXT NOT NULL
        CONSTRAINT kitchen_devices_device_type_check
        CHECK (device_type IN ('soil_probe', 'weather_station', 'hive_scale')),
    protocol          TEXT NOT NULL
        CONSTRAINT kitchen_devices_protocol_check
        CHECK (protocol IN ('chirpstack_v4', 'ttn_v3', 'mqtt', 'http')),
    block_id          TEXT NOT NULL CHECK (length(trim(block_id)) > 0),
    hive_id           TEXT NULL,
    field_map_json    JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_seen_at      TIMESTAMPTZ NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kitchen_devices_owner_block
    ON kitchen_devices (owner_farmer_id, block_id);

CREATE INDEX IF NOT EXISTS idx_kitchen_devices_owner_hive
    ON kitchen_devices (owner_farmer_id, hive_id)
    WHERE hive_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS kitchen_external_state (
    owner_farmer_id   TEXT NOT NULL CHECK (length(trim(owner_farmer_id)) > 0),
    block_id          TEXT NOT NULL CHECK (length(trim(block_id)) > 0),
    hive_id           TEXT NOT NULL DEFAULT '__BLOCK__',
    namespace         TEXT NOT NULL
        CONSTRAINT kitchen_external_state_namespace_check
        CHECK (namespace IN ('soil', 'weather', 'spray', 'hive_external')),
    metrics_json      JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (owner_farmer_id, block_id, hive_id, namespace)
);

CREATE INDEX IF NOT EXISTS idx_kitchen_external_state_owner_block
    ON kitchen_external_state (owner_farmer_id, block_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS kitchen_crop_spray_schedules (
    spray_id          TEXT PRIMARY KEY CHECK (length(trim(spray_id)) > 0),
    owner_farmer_id   TEXT NOT NULL CHECK (length(trim(owner_farmer_id)) > 0),
    block_id          TEXT NOT NULL CHECK (length(trim(block_id)) > 0),
    chemical_name     TEXT NOT NULL CHECK (length(trim(chemical_name)) > 0),
    bee_toxicity      TEXT NOT NULL
        CONSTRAINT kitchen_crop_spray_toxicity_check
        CHECK (bee_toxicity IN ('LOW', 'MODERATE', 'HIGH_CONTACT')),
    starts_at_utc     TIMESTAMPTZ NOT NULL,
    ends_at_utc       TIMESTAMPTZ NOT NULL,
    reentry_hours     INTEGER NOT NULL DEFAULT 24
        CONSTRAINT kitchen_crop_spray_reentry_hours_check
        CHECK (reentry_hours >= 0 AND reentry_hours <= 168),
    status            TEXT NOT NULL DEFAULT 'SCHEDULED'
        CONSTRAINT kitchen_crop_spray_status_check
        CHECK (status IN ('SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT kitchen_crop_spray_window_order_check
        CHECK (ends_at_utc >= starts_at_utc)
);

CREATE INDEX IF NOT EXISTS idx_kitchen_crop_spray_owner_block_status
    ON kitchen_crop_spray_schedules (owner_farmer_id, block_id, status, starts_at_utc DESC);

CREATE INDEX IF NOT EXISTS idx_kitchen_crop_spray_active_windows
    ON kitchen_crop_spray_schedules (owner_farmer_id, block_id, ends_at_utc)
    WHERE status IN ('SCHEDULED', 'ACTIVE');

COMMIT;
