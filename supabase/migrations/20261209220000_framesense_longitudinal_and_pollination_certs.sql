-- =============================================================================
-- BeeYield World-Class Stack Migration (Steps #2, #3, #4):
--   1. public.framesense_inspections  (longitudinal 4-layer comb telemetry)
--   2. public.pollination_certificates (QR-verified B2B orchard certificates)
--   3. public.sms_alert_dispatches     (Africa's Talking EN/SW SMS + 1-reply GT)
-- =============================================================================
-- Follows Supabase Postgres Best Practices:
--   - Explicit uuid PKs, timestamptz, bounded numeric percentages
--   - Composite B-tree indexes on (hive_id, inspected_at DESC) and (user_id, ...)
--   - Strict RLS using (select auth.uid()) initPlan optimization
-- =============================================================================

create table if not exists public.framesense_inspections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  hive_id text not null,
  apiary_name text,
  hive_type text not null default 'ktbh' check (hive_type in ('langstroth', 'ktbh', 'log')),
  inspection_mode text not null default 'quick' check (inspection_mode in ('quick', 'complete')),
  frame_side text not null default 'central_a',
  comb_found boolean not null default true,
  comb_area_fraction numeric(5, 4) not null default 0 check (comb_area_fraction >= 0 and comb_area_fraction <= 1),
  readable_pct numeric(5, 2) not null default 0 check (readable_pct >= 0 and readable_pct <= 100),
  unread_pct numeric(5, 2) not null default 100 check (unread_pct >= 0 and unread_pct <= 100),
  brood_area_pct numeric(5, 2) not null default 0 check (brood_area_pct >= 0 and brood_area_pct <= 100),
  reserves_area_pct numeric(5, 2) not null default 0 check (reserves_area_pct >= 0 and reserves_area_pct <= 100),
  empty_area_pct numeric(5, 2) not null default 0 check (empty_area_pct >= 0 and empty_area_pct <= 100),
  total_cells integer not null default 0 check (total_cells >= 0),
  workers_count integer not null default 0 check (workers_count >= 0),
  drones_count integer not null default 0 check (drones_count >= 0),
  queen_detected boolean not null default false,
  queen_cell_count integer not null default 0 check (queen_cell_count >= 0),
  queen_cup_count integer not null default 0 check (queen_cup_count >= 0),
  liebefeld_est_min integer not null default 0 check (liebefeld_est_min >= 0),
  liebefeld_est_max integer not null default 0 check (liebefeld_est_max >= 0),
  varroa_per_100_bees numeric(6, 2),
  eggs_present boolean not null default false,
  ai_enhanced boolean not null default false,
  cell_counts_json jsonb not null default '{}'::jsonb,
  area_percentages_json jsonb not null default '{}'::jsonb,
  ai_summary text,
  inspected_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_framesense_hive_time
  on public.framesense_inspections (hive_id, inspected_at desc);

create index if not exists idx_framesense_user_time
  on public.framesense_inspections (user_id, inspected_at desc);

alter table public.framesense_inspections enable row level security;

drop policy if exists "framesense_select_own" on public.framesense_inspections;
create policy "framesense_select_own"
  on public.framesense_inspections for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "framesense_insert_own" on public.framesense_inspections;
create policy "framesense_insert_own"
  on public.framesense_inspections for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "framesense_delete_own" on public.framesense_inspections;
create policy "framesense_delete_own"
  on public.framesense_inspections for delete
  to authenticated
  using (user_id = (select auth.uid()));


create table if not exists public.pollination_certificates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  certificate_code text not null unique,
  orchard_name text not null,
  crop_type text not null,
  county text not null,
  acreage numeric(8, 2) not null default 0 check (acreage >= 0),
  hives_deployed integer not null default 1 check (hives_deployed >= 1),
  avg_brood_pct numeric(5, 2) not null default 0 check (avg_brood_pct >= 0 and avg_brood_pct <= 100),
  avg_reserves_pct numeric(5, 2) not null default 0 check (avg_reserves_pct >= 0 and avg_reserves_pct <= 100),
  avg_liebefeld_bees integer not null default 0 check (avg_liebefeld_bees >= 0),
  avg_pollen_return_pct numeric(5, 2),
  biosecurity_grade text not null check (biosecurity_grade in ('Grade A — Export Ready', 'Grade B — Standard', 'Grade C — Needs Strengthening')),
  verification_hash text not null,
  issued_at timestamptz not null default now(),
  valid_until timestamptz not null default (now() + interval '45 days')
);

create index if not exists idx_pollination_certs_user_issued
  on public.pollination_certificates (user_id, issued_at desc);

alter table public.pollination_certificates enable row level security;

drop policy if exists "pollination_certs_select_own" on public.pollination_certificates;
create policy "pollination_certs_select_own"
  on public.pollination_certificates for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "pollination_certs_insert_own" on public.pollination_certificates;
create policy "pollination_certs_insert_own"
  on public.pollination_certificates for insert
  to authenticated
  with check (user_id = (select auth.uid()));


create table if not exists public.sms_alert_dispatches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  hive_id text not null,
  phone_e164 text not null,
  event_status text not null,
  locale text not null default 'sw' check (locale in ('en', 'sw')),
  message_body text not null,
  provider text not null default 'africastalking',
  provider_message_id text,
  delivery_status text not null default 'queued',
  farmer_reply_raw text,
  farmer_verdict text check (farmer_verdict in ('confirmed', 'false_alarm', 'unsure')),
  dispatched_at timestamptz not null default now(),
  replied_at timestamptz
);

create index if not exists idx_sms_dispatches_hive_time
  on public.sms_alert_dispatches (hive_id, dispatched_at desc);

create index if not exists idx_sms_dispatches_phone_time
  on public.sms_alert_dispatches (phone_e164, dispatched_at desc);

alter table public.sms_alert_dispatches enable row level security;

drop policy if exists "sms_dispatches_select_own" on public.sms_alert_dispatches;
create policy "sms_dispatches_select_own"
  on public.sms_alert_dispatches for select
  to authenticated
  using (user_id = (select auth.uid()));
