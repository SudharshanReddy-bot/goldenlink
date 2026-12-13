-- ============================================================================
-- GoldenLink / Setu - privacy and privilege migration
-- ============================================================================
-- Run once in the Supabase SQL editor on a project created before this file
-- existed (needs dashboard access; the anon key cannot run DDL). It applies
-- the same rules as the current schema.sql / phase2.sql:
--
--   * hospital-staff profile reads require consent = true
--   * cost_settings is read-only for anon; cost edits need a signed-in user
--   * anon may update only drill rows from the last 2 hours, and only the
--     columns backend.js patches (incidents: status, hospital_id, severity,
--     timeline; drill_logs: meta)
--   * anon may not delete anything
--   * no broad "grant all": only the privileges the app uses
--
-- Safe to re-run (policies are dropped first, grants are revoked then set).
-- The two-device, no-login drill demo keeps working: fresh drill rows,
-- hospitals read and the pilot cost read stay available to anon.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Policies
-- ----------------------------------------------------------------------------
drop policy if exists "incidents_anon_update_drill" on public.incidents;
create policy "incidents_anon_update_drill"
on public.incidents for update
to anon
using (is_drill = true and created_at > now() - interval '2 hours')
with check (is_drill = true and created_at > now() - interval '2 hours');

drop policy if exists "drills_anon_update" on public.drill_logs;
create policy "drills_anon_update"
on public.drill_logs for update
to anon
using (meta ->> 'is_drill' = 'true' and created_at > now() - interval '2 hours')
with check (meta ->> 'is_drill' = 'true' and created_at > now() - interval '2 hours');

drop policy if exists "cost_public_read" on public.cost_settings;
create policy "cost_public_read"
on public.cost_settings for select
to anon, authenticated
using (true);

drop policy if exists "cost_anon_update" on public.cost_settings;
drop policy if exists "cost_anon_insert" on public.cost_settings;
drop policy if exists "cost_auth_update" on public.cost_settings;
create policy "cost_auth_update"
on public.cost_settings for update
to authenticated
using (id = 'pilot')
with check (id = 'pilot');

drop policy if exists "cost_auth_insert" on public.cost_settings;
create policy "cost_auth_insert"
on public.cost_settings for insert
to authenticated
with check (id = 'pilot');

drop policy if exists "profiles_hospital_read" on public.medical_profiles;
create policy "profiles_hospital_read"
on public.medical_profiles for select
to authenticated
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

-- ----------------------------------------------------------------------------
-- Privileges: revoke the old broad grants, then grant only what the app uses.
-- ----------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated, service_role;
revoke all on all sequences in schema public from anon, authenticated, service_role;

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
