# Setu backend (Supabase) — beginner setup

Setu runs fully offline by default. Adding a free Supabase project
turns the demo into a working multi-device system: drill incidents,
hospital accept/pass decisions, drill logs and pilot costs sync between
browsers, and (only after sign-in + consent) your Medical ID card syncs
under owner-only security rules.

**This is still a drill sandbox.** Rows created by the app are tagged
`is_drill = true`. Nothing connects to 112 or a real ambulance service.
In an emergency, call **112**.

## 1. Create the project and tables

1. Create a free project at <https://supabase.com>.
2. Open **SQL Editor → New query**.
3. Paste all of [`schema.sql`](schema.sql), run it, then paste all of
   [`seed.sql`](seed.sql) and run it.
   - Already ran an older Phase 1 schema? Run [`phase2.sql`](phase2.sql)
     once instead — it adds the Phase 2–6 policies and is safe to re-run.
4. Run [`verify.sql`](verify.sql). The first query should be all `true`,
   and the last query should show **no anon policy on `medical_profiles`**.

## 2. Connect the app

1. In Supabase go to **Settings → API** and copy the **Project URL** and
   the public **anon key** (never the `service_role` key).
2. Open `assets/js/config.js` in this project and paste them into
   `supabaseUrl` / `supabaseAnonKey`. Leave `mode: 'auto'`.
3. Open `index.html`. The pill at the bottom of the sidebar should change
   from “Local demo data” to “Supabase · 4 hospitals”. Click it any time
   to see connection details, queue count and sign-in state.

No build step or install is needed — the app talks to Supabase REST/Auth
directly from `assets/js/backend.js`.

## 3. Try the multi-device demo

Phone → laptop walkthrough (timestamps, RLS check, mobile data):
[`docs/TWO-DEVICE.md`](../docs/TWO-DEVICE.md).

Open the app in **two browser windows** (or two tabs):

1. **Window A → Live demo:** load a scenario, press *Crash sensor*, then
   *Send now*. The sidebar pill shows the incident is queued/synced.
2. **Window B → Hospital ops:** within ~4 seconds the same alert appears
   (the app polls; Supabase Realtime is enabled by `phase2.sql` where the
   publication exists, polling is the fallback). Select that hospital tab
   and press **Accept & prepare**.
3. **Window A** updates to “accepted” and animates the ambulance; at
   arrival both windows show the completed handoff.
4. **Either window → Impact & evidence:** the drill appears in the shared
   drill log. **Medical ID** edits stay per-account (below).

Any status badges show the Supabase incident ref (e.g. `GL-TEST101` style
`GL-XXXXXXXX`) so you can find the row in **Table Editor → incidents**.

## 4. Optional: accounts, Medical ID sync and hospital staff

Drill incidents work without accounts. Medical profiles intentionally do
not — they are sensitive personal data.

1. In Supabase: **Authentication → Users → Add user**. Use a throwaway
   demo email/password (for a class demo you may also turn off
   “Confirm email” under **Authentication → Providers → Email**).
2. In the app: **Medical ID → Consent & sharing** → turn on
   *“Share during a crash alert”*, then use the **Sync this card to
   Supabase** card to sign in. The card uploads under Row Level Security:
   only your account can read it. Sign out or switch consent off to stop.
3. Optional staff scoping — link the user to a hospital so staff policies
   apply:

   ```sql
   insert into public.staff (user_id, hospital_id, role, display_name)
   select id, 'city', 'operator', 'Demo Desk'
   from auth.users where email = 'demo@test.dev';
   ```

   Hospital staff can then read profiles linked to incidents assigned to
   their hospital (`profiles_hospital_read` policy). The app itself only
   ever sends the incident roster snapshot needed for the drill.

## What syncs, and what stays local

| Data | Local mode | Supabase mode |
| --- | --- | --- |
| Hospital directory | Built-in samples (`data.js`) | `hospitals` table (read) |
| Crash alert lifecycle | In-memory scenario | `incidents` row: awaiting → accepted → en_route → arrived / failed, with `timeline` |
| Drill outcomes | `gl.drills.v1` | `drill_logs` rows, merged back into Impact & Evidence |
| Medical ID card | `gl.profile.v1` | `medical_profiles` — **only signed-in + consent on** |
| Pilot cost settings | `gl.cost.v1` | `cost_settings` (`id = 'pilot'`) |
| Triage pre-arrival notices, bay tweaks | Browser only | Still browser only (demo scope) |
| Offline behaviour | Everything local | Writes queue in `gl.outbox.v1`, flush on reconnect; service worker (`sw.js`, http(s) only) caches the shell |

## Security notes (read before any pilot)

- The **anon key is public by design**. Row Level Security decides what
  it can touch — that is the whole point of `schema.sql`.
- Anon access is deliberately narrow but present so the no-login demo
  works: drill incidents (`is_drill = true`) and drill logs
  (`meta.is_drill = 'true'`) only. **Before any real deployment, delete
  the `*_anon_*` drill policies and require authenticated staff.**
- Never put real patient data into drill rows, and never paste a
  `service_role` key into browser code.
- Medical profiles: owner-only RLS + an app-level consent gate. Turning
  consent off stops sync immediately (local edits remain in your browser).

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| Pill says “Supabase config needed” | URL/anon key empty in `assets/js/config.js` |
| Pill says “backend offline”, console shows HTTP 401/403 | Wrong key (must be the **anon** key), or `phase2.sql` not run yet |
| “No active hospitals returned” | `seed.sql` not run, or hospitals marked inactive |
| Hospital window never shows the alert | Different Supabase project in the two windows, or the scenario spot’s nearest hospital isn’t the tab you selected — the alert shows on its assigned hospital |
| Sign-in fails with “Invalid login credentials” | User not created in Authentication, or email confirmation still pending |
| Edits to Medical ID don’t sync | Consent off, or not signed in (see the sync card on that page) |

Test results: open `tests/supabase-tests.html` and `tests/local-tests.html`
(via `py -m http.server 8765`, then `http://127.0.0.1:8765/tests/…`) — they
drive the real store/backend against an in-memory mock of Supabase.
`py tests/check_project.py` runs the static security/structure checks.
