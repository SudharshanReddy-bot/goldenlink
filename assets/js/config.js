/* Setu — runtime configuration
   -------------------------------------------------------------------------
   The app works with no configuration: it uses the built-in sample hospitals
   and keeps everything in this browser.

   To connect the Supabase backend (Phases 1–6):
   1. Create a project at https://supabase.com
   2. Run supabase/schema.sql and supabase/seed.sql in the SQL editor
      (existing Phase 1 projects: run supabase/phase2.sql instead)
   3. Copy the Project URL and the public "anon" key from Settings → API
   4. Paste them below and reload index.html
   5. Optional, for Medical ID cloud sync + hospital-scoped staff access:
      create a user in Authentication → Users, sign in on the Medical ID
      page, and add a staff row (see supabase/README.md).

   With the backend connected, drill incidents/drills/costs sync between
   devices; the medical profile syncs only when signed in with consent on.

   Only the public anon key belongs in a browser. Never paste a service_role
   key here. Row Level Security in supabase/schema.sql decides what the anon
   key is allowed to read.
   ------------------------------------------------------------------------- */
window.GL_CONFIG = {
  /* Shown in the app footer. tools/build_all.py stamps the same value. */
  version: '1.1.2',

  /* 'auto'     — use Supabase when both values below are filled in
     'local'    — always use the built-in sample data (offline demo)
     'supabase' — always try Supabase, even if the values are missing */
  mode: 'auto',

  /* Example: 'https://abcdefghijkl.supabase.co' (no /rest/v1 suffix) */
  supabaseUrl: 'https://voashjcrunrujjpbovug.supabase.co',

  /* The public anon key, not the service_role key. */
  supabaseAnonKey: 'sb_publishable_DaaWk1pojdPYURktLK5z_Q_M-HggbT8',

  /* How long to wait before falling back to the built-in demo data. */
  timeoutMs: 8000
};
