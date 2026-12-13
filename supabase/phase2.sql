-- ============================================================================
-- GoldenLink — Phases 2–6 policies (additive migration)
-- ============================================================================
-- Run this once in the Supabase SQL editor IF you already ran the original
-- Phase 1 schema.sql. Fresh installs get the same policies from the updated
-- schema.sql, so running this file there is harmless (idempotent).
--
-- What this adds:
--   * incidents    — drill incidents can be created/updated/read with the anon
--                    key (is_drill = true only), plus hospital-staff access
--                    scoped by the staff table.
--   * drill_logs   — anon select/insert/update for drill rows only (no delete).
--   * cost_settings— the pilot row is readable by anon; only signed-in users write.
--   * medical_profiles — stays OWNER-ONLY. One profile per user (unique index)
--                    plus a narrow hospital-staff read for profiles linked to
--                    an incident assigned to their hospital.
--   * Realtime publication for incidents/drill_logs/hospitals (optional; the
--                    app polls as a fallback, so this is not required).
--
-- IMPORTANT — before any real pilot:
--   * Remove the anon drill policies below and require authenticated users.
--   * Drill rows contain demo/sample people only. Never put real patient
--     data in a table readable with the anon key.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- One cloud profile per signed-in user (NULL owners stay unrelated rows).
-- ----------------------------------------------------------------------------
create unique index if not exists medical_profiles_owner_unique_idx
  on public.medical_profiles (owner_id)
  where owner_id is not null;

-- ----------------------------------------------------------------------------
-- Incidents
-- ----------------------------------------------------------------------------
drop policy if exists "incidents_anon_insert_drill" on public.incidents;
create policy "incidents_anon_insert_drill"
on public.incidents for insert
to anon
with check (is_drill = true and status in ('alerted', 'awaiting', 'arming'));

drop policy if exists "incidents_anon_select_drill" on public.incidents;
create policy "incidents_anon_select_drill"
on public.incidents for select
to anon
using (is_drill = true);

drop policy if exists "incidents_anon_update_drill" on public.incidents;
create policy "incidents_anon_update_drill"
on public.incidents for update
to anon
using (is_drill = true and created_at > now() - interval '2 hours')
with check (is_drill = true and created_at > now() - interval '2 hours');

drop policy if exists "incidents_auth_insert_drill" on public.incidents;
create policy "incidents_auth_insert_drill"
on public.incidents for insert
to authenticated
with check (is_drill = true);

-- Signed-in hospital staff see incidents assigned to their hospital.
drop policy if exists "incidents_staff_select" on public.incidents;
create policy "incidents_staff_select"
on public.incidents for select
to authenticated
using (
  exists (
    select 1 from public.staff s
    where s.user_id = auth.uid()
      and (s.role = 'admin' or s.hospital_id = incidents.hospital_id)
  )
);

drop policy if exists "incidents_staff_update" on public.incidents;
create policy "incidents_staff_update"
on public.incidents for update
to authenticated
using (
  exists (
    select 1 from public.staff s
    where s.user_id = auth.uid()
      and (s.role = 'admin' or s.hospital_id = incidents.hospital_id)
  )
)
with check (
  exists (
    select 1 from public.staff s
    where s.user_id = auth.uid()
      and (s.role = 'admin' or s.hospital_id = incidents.hospital_id)
  )
);

-- ----------------------------------------------------------------------------
-- Drill logs (drill rows only for anon; the app tags every row it creates)
-- ----------------------------------------------------------------------------
drop policy if exists "drills_anon_select" on public.drill_logs;
create policy "drills_anon_select"
on public.drill_logs for select
to anon
using (meta ->> 'is_drill' = 'true');

drop policy if exists "drills_anon_insert" on public.drill_logs;
create policy "drills_anon_insert"
on public.drill_logs for insert
to anon
with check (meta ->> 'is_drill' = 'true');

drop policy if exists "drills_anon_update" on public.drill_logs;
create policy "drills_anon_update"
on public.drill_logs for update
to anon
using (meta ->> 'is_drill' = 'true' and created_at > now() - interval '2 hours')
with check (meta ->> 'is_drill' = 'true' and created_at > now() - interval '2 hours');

drop policy if exists "drills_anon_delete" on public.drill_logs;
-- Anon may NOT delete drill logs: the key is public, so that let anyone wipe
-- every drill row. Cleanup is a service-role / dashboard action.

drop policy if exists "drills_auth_insert" on public.drill_logs;
create policy "drills_auth_insert"
on public.drill_logs for insert
to authenticated
with check (meta ->> 'is_drill' = 'true');

drop policy if exists "drills_auth_select" on public.drill_logs;
create policy "drills_auth_select"
on public.drill_logs for select
to authenticated
using (meta ->> 'is_drill' = 'true');

-- ----------------------------------------------------------------------------
-- Pilot cost settings (single non-sensitive row)
-- ----------------------------------------------------------------------------
drop policy if exists "cost_public_read" on public.cost_settings;
create policy "cost_public_read"
on public.cost_settings for select
to anon, authenticated
using (true);

-- Cost edits are a signed-in action. Anon may read the pilot row, never write.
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

-- ----------------------------------------------------------------------------
-- Medical profiles: hospital staff may read a profile ONLY when it is linked
-- to an incident assigned to their hospital. Column-level minimisation is
-- still the app's job (request only the fields the desk needs).
-- ----------------------------------------------------------------------------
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
-- Realtime (optional). Guarded so the file still runs on a plain Postgres
-- without the supabase_realtime publication.
-- ----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.incidents;
  end if;
exception when others then
  null;
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.drill_logs;
  end if;
exception when others then
  null;
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.hospitals;
  end if;
exception when others then
  null;
end $$;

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
