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
--   * drill_logs   — anon CRUD for drill rows only (meta.is_drill = 'true').
--   * cost_settings— the single non-sensitive pilot row is readable/updatable.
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
using (is_drill = true)
with check (is_drill = true);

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
using (meta ->> 'is_drill' = 'true')
with check (meta ->> 'is_drill' = 'true');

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

drop policy if exists "cost_anon_update" on public.cost_settings;
create policy "cost_anon_update"
on public.cost_settings for update
to anon, authenticated
using (true)
with check (true);

drop policy if exists "cost_anon_insert" on public.cost_settings;
create policy "cost_anon_insert"
on public.cost_settings for insert
to anon, authenticated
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
  exists (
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
-- API roles. Older Supabase projects granted these by default; newer ones do
-- not, and the app then gets "permission denied for table hospitals" even
-- with correct RLS policies. RLS is still the gate - audit_log and staff have
-- no anon policies, and medical_profiles has none for anon at all.
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
