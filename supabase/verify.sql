-- ============================================================================
-- GoldenLink — Phase 1 verification
-- ============================================================================
-- Run in the Supabase SQL editor after schema.sql and seed.sql.
-- The first query should return true for every column.
-- ============================================================================

select
  (select count(*) from public.hospitals where active) = 4 as hospitals_seeded,
  (select count(*) from public.hospitals where active and trauma) = 3 as trauma_centres,
  (select count(*) from public.hospitals
     where active and id in ('city', 'sunrise', 'district', 'metro')) = 4 as app_ids_present,
  (select count(*) from public.hospitals where bays_free > bays) = 0 as bay_counts_valid,
  (select count(*) from public.hospitals
     where x between 0 and 720 and y between 0 and 420) = 4 as map_coordinates_valid,
  (select count(*) from public.hospitals where not active) = 0 as no_hidden_hospitals;

-- Inspect the directory exactly as the app will receive it.
select id, name, short_name, trauma, bays, bays_free, sort_order, active
from public.hospitals
order by sort_order, id;

-- Every table that carries patient or operational data must have RLS on.
select relname, relrowsecurity as rls_enabled
from pg_class
where relnamespace = 'public'::regnamespace
  and relname in ('hospitals', 'medical_profiles', 'incidents', 'drill_logs',
                  'cost_settings', 'staff', 'audit_log')
order by relname;

-- Phase 1 should show only the hospital read policy plus owner-only profile
-- policies and the staff self-read policy. There must be no anon write policy.
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- ============================================================================
-- Phase 2–6 verification (run after phase2.sql on upgraded projects)
-- ============================================================================
-- No anon policy may expose medical_profiles:
select count(*) = 0 as profiles_not_anon_readable
from pg_policies
where schemaname = 'public' and tablename = 'medical_profiles'
  and roles::text like '%anon%';

-- One cloud profile per user:
select count(*) = 1 as profile_owner_unique_index
from pg_indexes
where schemaname = 'public' and indexname = 'medical_profiles_owner_unique_idx';

-- Drill policies must exist for incidents + drill_logs:
select
  (select count(*) from pg_policies where tablename = 'incidents') >= 5 as incident_policies,
  (select count(*) from pg_policies where tablename = 'drill_logs') >= 5 as drill_policies;

-- End-to-end smoke rows (safe to delete afterwards):
--   insert into incidents (source, status, hospital_id, is_drill, place)
--     values ('sensor', 'awaiting', 'city', true, 'Verify drill')
--     returning id, public_ref, status;
--   update incidents set status = 'accepted' where place = 'Verify drill';
--   select id, public_ref, status, hospital_id from incidents
--     where place = 'Verify drill';

-- ============================================================================
-- Privacy hardening (phase3-privacy.sql). Every column below should be true.
-- ============================================================================
select
  not has_table_privilege('anon', 'public.incidents', 'DELETE') as anon_cannot_delete_incidents,
  not has_table_privilege('anon', 'public.drill_logs', 'DELETE') as anon_cannot_delete_drills,
  not has_table_privilege('anon', 'public.cost_settings', 'INSERT') as anon_cannot_insert_cost,
  not has_table_privilege('anon', 'public.cost_settings', 'UPDATE') as anon_cannot_update_cost,
  has_column_privilege('anon', 'public.incidents', 'status', 'UPDATE') as anon_can_update_status,
  has_column_privilege('anon', 'public.incidents', 'timeline', 'UPDATE') as anon_can_update_timeline,
  not has_column_privilege('anon', 'public.incidents', 'patient_name', 'UPDATE') as anon_cannot_update_patient_name,
  has_column_privilege('anon', 'public.drill_logs', 'meta', 'UPDATE') as anon_can_update_drill_meta;

select
  (select count(*) from pg_policies
    where schemaname = 'public' and policyname = 'profiles_hospital_read'
      and qual like '%consent%') = 1 as profile_read_requires_consent,
  (select count(*) from pg_policies
    where schemaname = 'public' and tablename = 'cost_settings'
      and roles::text like '%anon%' and cmd in ('INSERT', 'UPDATE')) = 0 as no_anon_cost_writes,
  (select count(*) from pg_policies
    where schemaname = 'public'
      and policyname in ('incidents_anon_update_drill', 'drills_anon_update')
      and qual like '%created_at%' and qual like '%interval%') = 2 as anon_updates_time_boxed;
