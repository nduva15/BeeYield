-- ============================================================================
-- BeeYield Scientific Health -> Pollination EPU, 24h Swap SLA & Yield Proof
-- Implements Section 4.2 of docs/BEEYIELD_HEALTH_POLLINATION_SCIENTIFIC_REPORT.md
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.pollination_epu_audits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  hive_id TEXT NOT NULL,
  orchard_name TEXT,
  crop_id TEXT NOT NULL DEFAULT 'avocado',
  checkpoint TEXT NOT NULL DEFAULT 'day0_dropoff'
    CHECK (checkpoint IN ('day0_dropoff', 'day7_midbloom', 'day14_pullout', 'ad_hoc')),
  region_aez TEXT NOT NULL DEFAULT 'east_africa_savannah',
  subspecies TEXT NOT NULL DEFAULT 'Apis mellifera scutellata',
  epu_per_hive DOUBLE PRECISION NOT NULL,
  epu_efficiency_pct INTEGER NOT NULL,
  m_brood DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  m_disease DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  m_climate DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  m_traffic DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  readiness_grade TEXT NOT NULL,
  active_modalities TEXT[] NOT NULL DEFAULT '{}',
  vpd_kpa DOUBLE PRECISION,
  pressure_delta_3h_hpa DOUBLE PRECISION,
  anomalies JSONB NOT NULL DEFAULT '[]'::jsonb,
  certificate_code TEXT,
  verification_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pollination_epu_audits_user_created
  ON public.pollination_epu_audits (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pollination_epu_audits_hive
  ON public.pollination_epu_audits (hive_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.pollination_sla_swaps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  audit_id UUID REFERENCES public.pollination_epu_audits(id) ON DELETE SET NULL,
  hive_id TEXT NOT NULL,
  orchard_block TEXT NOT NULL DEFAULT 'Block A',
  trigger_anomaly_code TEXT NOT NULL,
  epu_at_trigger DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'triggered'
    CHECK (status IN ('triggered', 'dispatched', 'replaced', 'verified')),
  replacement_hive_id TEXT,
  sla_deadline_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pollination_sla_swaps_status
  ON public.pollination_sla_swaps (status, sla_deadline_at ASC);

CREATE TABLE IF NOT EXISTS public.pollination_yield_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  orchard_name TEXT NOT NULL,
  crop_id TEXT NOT NULL,
  region_aez TEXT NOT NULL DEFAULT 'east_africa_savannah',
  area_ha DOUBLE PRECISION NOT NULL CHECK (area_ha > 0),
  physical_hives INTEGER NOT NULL CHECK (physical_hives > 0),
  mean_epu_delivered DOUBLE PRECISION NOT NULL,
  baseline_yield_kg_per_ha DOUBLE PRECISION NOT NULL CHECK (baseline_yield_kg_per_ha > 0),
  actual_yield_kg_per_ha DOUBLE PRECISION NOT NULL CHECK (actual_yield_kg_per_ha >= 0),
  verified_yield_lift_pct DOUBLE PRECISION GENERATED ALWAYS AS (
    ROUND((((actual_yield_kg_per_ha - baseline_yield_kg_per_ha) / baseline_yield_kg_per_ha) * 100.0)::numeric, 2)::double precision
  ) STORED,
  farmgate_price_usd_per_kg DOUBLE PRECISION NOT NULL DEFAULT 0.95,
  certificate_code TEXT,
  harvest_season TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pollination_yield_proofs_user
  ON public.pollination_yield_proofs (user_id, created_at DESC);

ALTER TABLE public.pollination_epu_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pollination_sla_swaps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pollination_yield_proofs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own EPU audits" ON public.pollination_epu_audits;
CREATE POLICY "Users manage own EPU audits"
  ON public.pollination_epu_audits
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own SLA swaps" ON public.pollination_sla_swaps;
CREATE POLICY "Users manage own SLA swaps"
  ON public.pollination_sla_swaps
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own yield proofs" ON public.pollination_yield_proofs;
CREATE POLICY "Users manage own yield proofs"
  ON public.pollination_yield_proofs
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
