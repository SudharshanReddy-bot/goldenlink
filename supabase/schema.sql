-- ============================================================================
-- GoldenLink — Supabase schema (Phase 1)
-- ============================================================================
-- Run this once in the Supabase SQL editor, then run seed.sql.
--
-- Phase 1 wiring in the app reads only public.hospitals. The other tables are
-- created now so Phases 2–6 can add incident reporting, hospital acceptance,
-- medical profiles, drill logs and cost settings without another migration.
--
-- Security model in this file:
--   * hospitals: public read of active rows (anon + authenticated)
--   * medical_profiles: owner-only through Supabase Auth (auth.uid()), plus a
--     narrow hospital-staff read for profiles linked to their incidents
--   * staff: each signed-in user can read their own row
--   * incidents / drill_logs: anon access restricted to DRILL rows only
--     (is_drill = true / meta.is_drill = 'true') so the no-login demo can run;
--     signed-in hospital staff are scoped to their own hospital via staff.
--   * cost_settings: the single non-sensitive pilot row is public.
--   * audit_log: service role only.
--
-- Before any real pilot, remove the anon drill policies and require
-- authenticated hospital staff. Never store real patient data in drill rows.
-- ============================================================================

-- Safe to re-run for the objects it owns. Existing data is left untouched.
create table if not exists public.hospitals (
  id             text primary key,
  name           text not null check (char_length(name) between 1 and 160),
  short_name     text not null check (char_length(short_name) between 1 and 80),
  area           text,
  -- Demo-map coordinates in the app's 720 × 420 SVG space.
  x              numeric not null default 0,
  y              numeric not null default 0,
  -- Real-world coordinates for a future PostGIS / map integration.
  lat            double precision,
  lng            double precision,
  trauma         boolean not null default false,
  level          text,
  level_short    text,
  bays           integer not null default 0 check (bays >= 0),
  bays_free      integer not null default 0 check (bays_free >= 0 and bays_free <= bays),
  teams          integer not null default 0 check (teams >= 0),
  team           text,
  avg_accept     integer check (avg_accept is null or avg_accept >= 0),
  phone          text,
  blood_bank     jsonb not null default '{}'::jsonb,
  capacity       text,
  colour         text not null default '#f2c14e',
  active         boolean not null default true,
  sort_order     integer not null default 100,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.medical_profiles (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid references auth.users(id) on delete cascade,
  public_ref       text not null unique default ('GL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  name             text not null check (char_length(name) between 1 and 120),
  age              integer check (age is null or age between 0 and 120),
  sex              text,
  blood_group      text,
  phone            text,
  allergies        text,
  medications      text,
  conditions       text,
  notes            text,
  contacts         jsonb not null default '[]'::jsonb,
  consent          boolean not null default false,
  share_bystander  boolean not null default false,
  organ_donor      boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists public.incidents (
  id             uuid primary key default gen_random_uuid(),
  public_ref     text not null unique default ('GL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  source         text not null default 'sensor'
                 check (source in ('sensor', 'bystander', 'manual', 'profile')),
  status         text not null default 'alerted'
                 check (status in ('arming', 'alerted', 'awaiting', 'accepted', 'declined',
                                   'en_route', 'arrived', 'cancelled', 'failed', 'closed')),
  severity       text check (severity is null or severity in ('RED', 'AMBER', 'GREEN')),
  location       jsonb not null default '{}'::jsonb,
  place          text,
  hospital_id    text references public.hospitals(id) on delete set null,
  profile_id     uuid references public.medical_profiles(id) on delete set null,
  patient_name   text,
  patient_age    integer check (patient_age is null or patient_age between 0 and 120),
  blood_group    text,
  notes          text,
  is_drill       boolean not null default true,
  timeline       jsonb not null default '[]'::jsonb
);

create table if not exists public.drill_logs (
  id             uuid primary key default gen_random_uuid(),
  incident_id    uuid references public.incidents(id) on delete set null,
  hospital_id    text references public.hospitals(id) on delete set null,
  client_ref     text,
  created_at     timestamptz not null default now(),
  trigger        text,
  spot           text,
  crash_to_alert numeric,
  alert_to_accept numeric,
  passengers     integer check (passengers is null or passengers >= 0),
  level          text check (level is null or level in ('RED', 'AMBER', 'GREEN')),
  outcome        text,
  meta           jsonb not null default '{}'::jsonb
);

create table if not exists public.cost_settings (
  id          text primary key default 'pilot',
  vehicles    integer not null default 100 check (vehicles between 1 and 10000),
  sensors     boolean not null default false,
  updated_at  timestamptz not null default now()
);

create table if not exists public.staff (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  hospital_id  text references public.hospitals(id) on delete set null,
  role         text not null default 'viewer' check (role in ('viewer', 'operator', 'admin')),
  display_name text,
  created_at   timestamptz not null default now()
);

create table if not exists public.audit_log (
  id          bigint generated always as identity primary key,
  actor       uuid,
  action      text not null,
  table_name  text not null,
  record_id   text,
  created_at  timestamptz not null default now(),
  meta        jsonb not null default '{}'::jsonb
);

create index if not exists incidents_created_at_idx on public.incidents (created_at desc);
create index if not exists incidents_hospital_status_idx on public.incidents (hospital_id, status);
create index if not exists drill_logs_created_at_idx on public.drill_logs (created_at desc);
create index if not exists medical_profiles_owner_idx on public.medical_profiles (owner_id);
create index if not exists hospitals_active_sort_idx on public.hospitals (active, sort_order);

-- Keep updated_at honest without trusting the browser.
create or replace function public.gl_touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists hospitals_touch_updated_at on public.hospitals;
create trigger hospitals_touch_updated_at
before update on public.hospitals
for each row execute function public.gl_touch_updated_at();

drop trigger if exists medical_profiles_touch_updated_at on public.medical_profiles;
create trigger medical_profiles_touch_updated_at
before update on public.medical_profiles
for each row execute function public.gl_touch_updated_at();

drop trigger if exists incidents_touch_updated_at on public.incidents;
create trigger incidents_touch_updated_at
before update on public.incidents
for each row execute function public.gl_touch_updated_at();

drop trigger if exists cost_settings_touch_updated_at on public.cost_settings;
create trigger cost_settings_touch_updated_at
before update on public.cost_settings
for each row execute function public.gl_touch_updated_at();

-- ----------------------------------------------------------------------------
-- Row Level Security
-- ----------------------------------------------------------------------------
alter table public.hospitals enable row level security;
alter table public.medical_profiles enable row level security;
alter table public.incidents enable row level security;
alter table public.drill_logs enable row level security;
alter table public.cost_settings enable row level security;
alter table public.staff enable row level security;
alter table public.audit_log enable row level security;

-- The directory is public because the app must render it before sign-in.
drop policy if exists "hospitals_public_read" on public.hospitals;
create policy "hospitals_public_read"
on public.hospitals
for select
to anon, authenticated
using (active = true);

-- A signed-in person can read and maintain only their own medical profile.
drop policy if exists "profiles_owner_read" on public.medical_profiles;
create policy "profiles_owner_read"
on public.medical_profiles
for select
to authenticated
using (owner_id = auth.uid());

drop policy if exists "profiles_owner_insert" on public.medical_profiles;
create policy "profiles_owner_insert"
on public.medical_profiles
for insert
to authenticated
with check (owner_id = auth.uid());

drop policy if exists "profiles_owner_update" on public.medical_profiles;
create policy "profiles_owner_update"
on public.medical_profiles
for update
to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

drop policy if exists "profiles_owner_delete" on public.medical_profiles;
create policy "profiles_owner_delete"
on public.medical_profiles
for delete
to authenticated
using (owner_id = auth.uid());

-- Hospital staff can read the row that links them to a hospital and role.
drop policy if exists "staff_read_own" on public.staff;
create policy "staff_read_own"
on public.staff
for select
to authenticated
using (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- Phases 2–6 policies (kept identical to supabase/phase2.sql, which upgrades
-- databases created from the original Phase 1 schema). Drill rows only for
-- anon; medical profiles stay owner-only.
-- ----------------------------------------------------------------------------
create unique index if not exists medical_profiles_owner_unique_idx
  on public.medical_profiles (owner_id)
  where owner_id is not null;

drop policy if exists "incidents_anon_insert_drill" on public.incidents;
create policy "incidents_anon_insert_drill"
on public.incidents for insert to anon
with check (is_drill = true and status in ('alerted', 'awaiting', 'arming'));

drop policy if exists "incidents_anon_select_drill" on public.incidents;
create policy "incidents_anon_select_drill"
on public.incidents for select to anon
using (is_drill = true);

drop policy if exists "incidents_anon_update_drill" on public.incidents;
create policy "incidents_anon_update_drill"
on public.incidents for update to anon
using (is_drill = true and created_at > now() - interval '2 hours')
with check (is_drill = true and created_at > now() - interval '2 hours');

drop policy if exists "incidents_auth_insert_drill" on public.incidents;
create policy "incidents_auth_insert_drill"
on public.incidents for insert to authenticated
with check (is_drill = true);

drop policy if exists "incidents_staff_select" on public.incidents;
create policy "incidents_staff_select"
on public.incidents for select to authenticated
using (
  exists (select 1 from public.staff s
          where s.user_id = auth.uid()
            and (s.role = 'admin' or s.hospital_id = incidents.hospital_id))
);

drop policy if exists "incidents_staff_update" on public.incidents;
create policy "incidents_staff_update"
on public.incidents for update to authenticated
using (
  exists (select 1 from public.staff s
          where s.user_id = auth.uid()
            and (s.role = 'admin' or s.hospital_id = incidents.hospital_id))
)
with check (
  exists (select 1 from public.staff s
          where s.user_id = auth.uid()
            and (s.role = 'admin' or s.hospital_id = incidents.hospital_id))
);

drop policy if exists "drills_anon_select" on public.drill_logs;
create policy "drills_anon_select"
on public.drill_logs for select to anon
using (meta ->> 'is_drill' = 'true');

drop policy if exists "drills_anon_insert" on public.drill_logs;
create policy "drills_anon_insert"
on public.drill_logs for insert to anon
with check (meta ->> 'is_drill' = 'true');

drop policy if exists "drills_anon_update" on public.drill_logs;
create policy "drills_anon_update"
on public.drill_logs for update to anon
using (meta ->> 'is_drill' = 'true' and created_at > now() - interval '2 hours')
with check (meta ->> 'is_drill' = 'true' and created_at > now() - interval '2 hours');

drop policy if exists "drills_anon_delete" on public.drill_logs;
-- Anon may NOT delete drill logs: the key is public, so that let anyone wipe
-- every drill row. Cleanup is a service-role / dashboard action.

drop policy if exists "drills_auth_insert" on public.drill_logs;
create policy "drills_auth_insert"
on public.drill_logs for insert to authenticated
with check (meta ->> 'is_drill' = 'true');

drop policy if exists "drills_auth_select" on public.drill_logs;
create policy "drills_auth_select"
on public.drill_logs for select to authenticated
using (meta ->> 'is_drill' = 'true');

drop policy if exists "cost_public_read" on public.cost_settings;
create policy "cost_public_read"
on public.cost_settings for select to anon, authenticated
using (true);

-- Cost edits are a signed-in action. Anon may read the pilot row, never write.
drop policy if exists "cost_anon_update" on public.cost_settings;
drop policy if exists "cost_anon_insert" on public.cost_settings;
drop policy if exists "cost_auth_update" on public.cost_settings;
create policy "cost_auth_update"
on public.cost_settings for update to authenticated
using (id = 'pilot') with check (id = 'pilot');

drop policy if exists "cost_auth_insert" on public.cost_settings;
create policy "cost_auth_insert"
on public.cost_settings for insert to authenticated
with check (id = 'pilot');

drop policy if exists "profiles_hospital_read" on public.medical_profiles;
create policy "profiles_hospital_read"
on public.medical_profiles for select to authenticated
using (
  medical_profiles.consent = true
  and exists (
    select 1
    from public.incidents i
    join public.staff s on s.hospital_id = i.hospital_id
    where i.profile_id = medical_profiles.id
      and s.user_id = auth.uid()
      and (s.role = 'admin' or s.hospital_id = i.hospital_id)
  )
);

-- No anon policies on staff writes or audit_log. The service role can still
-- manage those tables from the dashboard.

comment on table public.hospitals is
  'Phase 1: public trauma-centre directory. x/y are demo-map coordinates; lat/lng are for a future map integration.';
comment on table public.medical_profiles is
  'Sensitive health data. Owner-only RLS. Only minimal fields should be exposed to a receiving hospital.';
comment on table public.incidents is
  'Drill incidents. Anon access is restricted to is_drill=true rows; staff are hospital-scoped.';
comment on table public.drill_logs is
  'One row per drill outcome for the Impact & Evidence view.';
comment on table public.audit_log is
  'Append-only access log for later phases. Never expose it to the anon key.';

-- ----------------------------------------------------------------------------
-- API roles. PostgREST connects as anon / authenticated / service_role.
-- Only the privileges the app actually uses are granted; RLS stays the gate.
-- Anon may never delete, and may only update the columns backend.js patches
-- on drill rows from the last two hours (policies above).
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;

grant select on public.hospitals to anon, authenticated;

grant select, insert on public.incidents to anon;
grant update (status, hospital_id, severity, timeline) on public.incidents to anon;
grant select, insert, update on public.incidents to authenticated;

grant select, insert on public.drill_logs to anon;
grant update (meta) on public.drill_logs to anon;
grant select, insert on public.drill_logs to authenticated;

grant select, insert, update, delete on public.medical_profiles to authenticated;

grant select on public.cost_settings to anon;
grant select, insert, update on public.cost_settings to authenticated;

grant select on public.staff to authenticated;

grant select, insert on public.audit_log to service_role;
grant usage, select on all sequences in schema public to service_role;
