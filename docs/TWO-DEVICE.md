# Two-device alert: phone → laptop hospital desk

Goal: a drill crash alert created on your **phone** appears on the
**laptop's Hospital ops** desk within a few seconds, and Accept / Pass flows
back to the phone.

How it works: both devices talk to the same Supabase project over the
internet. The phone inserts an `incidents` row; the laptop polls every 4 s
(`POLL_MS` in `assets/js/backend.js`) and hydrates it into the scenario;
Accept / Pass patches the row and the phone picks the change up on its next
poll. No phone-to-laptop connection or LAN is needed.

> Simulation only. Every row is `is_drill = true`. Nothing contacts 112, an
> ambulance or a hospital.

## 1. Supabase project (once, on a computer)

1. Create a free project at <https://supabase.com>.
2. **SQL Editor → New query**: run `supabase/schema.sql`, then
   `supabase/seed.sql`. (Database created from the older Phase 1 schema:
   run `supabase/phase2.sql` instead.)
3. Run `supabase/verify.sql` - the first query must return all `true`.
4. **Settings → API**: copy the **Project URL** and the public **anon key**.
   Never use the `service_role` key in the app.
5. Paste them into `assets/js/config.js` (`supabaseUrl`, `supabaseAnonKey`,
   `mode: 'auto'`).

## 2. Put the SAME config on both devices

`config.js` is part of each copy of the app, so both devices must point at
the same Supabase project:

- **Laptop**: the project folder you serve locally
  (`py -m http.server 8765`).
- **Phone**: either the hosted HTTPS link, or the APK. The APK contains a
  snapshot of `assets/js/` at build time - if you change `config.js`, rebuild
  it with `powershell -ExecutionPolicy Bypass -File tools/build_apk.ps1`.
  An APK built before you added the URL/key will stay in local mode.

Open the app on both. The sidebar pill must read “Supabase · N hospitals”
(or similar) on both devices. If it says “Local demo data” on one, its
config is different.

## 3. Run the two-device test

1. **Laptop** → Hospital ops. Leave it on any tab; when the alert arrives the
   desk snaps to the receiving hospital automatically.
2. **Phone** → Live demo → tick the passengers → **Crash sensor** → either
   wait 20 s or press **Send now**. (Do not use a real crash - press the
   button.)
3. Watch the laptop: the incident appears within ~4 s with the medical card,
   passenger count and coordinates.
4. **Laptop** → **Accept & prepare** (or **Decline / pass on**).
5. **Phone**: the scenario flips to accepted (or moves to the next hospital
   after a pass) on its next poll.
6. **Both** → Impact & evidence: the drill is in the shared log.

## 4. Timestamps: sent, received, accepted

In the Supabase SQL editor:

```sql
select public_ref, status, hospital_id,
       created_at  as sent_at,          -- phone created the alert
       updated_at  as last_change_at,   -- accept/pass/arrive patches
       timeline                        -- app-side event log with times
from public.incidents
where is_drill = true
order by created_at desc
limit 5;
```

- **Sent**: `created_at` (phone).
- **Received**: the laptop's next poll - at most `POLL_MS` = 4 s later; the
  laptop timeline logs “Live drill incident synced from Supabase”.
- **Accepted**: the first `updated_at` with `status = 'accepted'` (or the
  matching `drill_logs.created_at`).

Unpack the timeline:

```sql
select public_ref, t->>'at' as at, t->>'text' as event
from public.incidents, jsonb_array_elements(timeline) as t
where is_drill = true
order by (t->>'at')::bigint
limit 20;
```

## 5. RLS rules (what the anon key may do)

Policies in `supabase/schema.sql`:

| Table | anon | authenticated |
| --- | --- | --- |
| `hospitals` | select active rows | select active rows |
| `incidents` | insert/select/update only `is_drill = true` rows; insert restricted to status `alerted`, `awaiting`, `arming` | staff of the hospital (or admin) can select/update |
| `drill_logs` | select/insert/update only `meta->>'is_drill' = 'true'` (no delete) | insert drills; select drills |
| `medical_profiles` | **no policy** (no access) | owner-only, plus narrow hospital-staff read |
| `cost_settings` | select/update/insert the `pilot` row | same |
| `staff` | no access | read own row |
| `audit_log` | no access | no access (service role only) |

Inspect them yourself:

```sql
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;
```

Known demo trade-off: anon can update **any column** of a drill incident
(status, hospital_id...). That is what makes the no-login hospital desk
work. Before any real pilot, delete the `*_anon_*` drill policies and require
authenticated staff.

## 6. Testing on mobile data

1. Turn Wi-Fi **off** on the phone (keep mobile data). The laptop can stay on
   Wi-Fi or a hotspot - they do not talk to each other.
2. Open the app on the phone (APK, or the hosted HTTPS link) and repeat
   section 3.
3. Both devices only need to reach `https://<your-project>.supabase.co`. If
   college Wi-Fi blocks outbound calls, mobile data often works better.
4. To prove no LAN is involved: the laptop can be on a different network
   entirely (e.g., phone hotspot vs home Wi-Fi), as long as both reach
   Supabase.

If the app itself is served from `http://192.168.x.x:8765`, the phone still
needs that LAN server for the page. Use the APK or an HTTPS host to remove
that dependency.

## 7. Troubleshooting

| Symptom | Real cause |
| --- | --- |
| Pill says “Supabase config needed” | URL/key empty in that device's config |
| “backend offline”, HTTP 401/403 | Wrong key (must be the anon key) or `phase2.sql` not applied |
| Phone sees the alert, laptop doesn't | Different Supabase projects on the two devices |
| Laptop never shows the alert | The alert is assigned to a different hospital tab - open Hospital ops and let it auto-select |
| Accept doesn't reach the phone | Queued write: check the pill's queue count, reconnect, wait for the next poll |
| Works on Wi-Fi, not on mobile data | The page itself is hosted on the LAN - use the APK or HTTPS host |
