#!/usr/bin/env python3
"""Static checks for the Setu project (no network, no Node needed).

    py tests/check_project.py

Complements the browser suites in tests/*-tests.html, which exercise the
running app against a mock Supabase. Exit code 0 only if every check passes.
"""
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FAILURES = []


def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail and not cond else ""))
    if not cond:
        FAILURES.append(name)


def read(rel):
    return (ROOT / rel).read_text(encoding="utf-8")


# --- referenced assets exist -------------------------------------------------
index = read("index.html")
refs = re.findall(r'(?:src|href)="((?:assets|labs)/[^"]+)"', index)
missing = [r for r in refs if not (ROOT / r).exists()]
check("index.html asset references exist", not missing, ", ".join(missing))
check("index.html loads config before backend",
      index.find("assets/js/config.js") < index.find("assets/js/backend.js"))

# --- no secrets in the browser bundle -----------------------------------------
config = read("assets/js/config.js")
check("config.js has no JWT-shaped key", not re.search(r"eyJ[A-Za-z0-9_-]+\.eyJ", config))
check("config.js warns against service_role keys", "supabaseAnonKey" in config and "service_role" in config)

# --- SQL: RLS + drill-only anon + owner-only profiles --------------------------
schema = read("supabase/schema.sql")
phase2 = read("supabase/phase2.sql")
for table in ("hospitals", "medical_profiles", "incidents", "drill_logs", "cost_settings", "staff", "audit_log"):
    check(f"schema.sql enables RLS on {table}", f"alter table public.{table} enable row level security" in schema)
for label, sql in (("schema.sql", schema), ("phase2.sql", phase2)):
    check(f"{label}: incidents anon limited to drill rows",
          "incidents_anon_insert_drill" in sql and "is_drill = true" in sql)
    check(f"{label}: drill_logs anon limited to drill meta", "meta ->> 'is_drill' = 'true'" in sql)
    check(f"{label}: profile owner unique index", "medical_profiles_owner_unique_idx" in sql)
    check(f"{label}: profile hospital-staff read is narrow", "profiles_hospital_read" in sql)
    # No policy granting anon on medical_profiles (owner policies are authenticated-only).
    anon_profile = re.search(r"create policy[^;]*on public\.medical_profiles[^;]*to\s+anon", sql, re.S)
    check(f"{label}: no anon policy on medical_profiles", not anon_profile)
    staff_read = re.search(r'create policy "profiles_hospital_read".*?;', sql, re.S)
    check(f"{label}: hospital profile read requires consent",
          bool(staff_read) and "consent" in staff_read.group(0))
    check(f"{label}: cost_settings is read-only for anon",
          not re.search(r'create policy "cost_\w+"[^;]*for (insert|update)[^;]*to [^;]*anon', sql, re.S))
    check(f"{label}: anon updates are time-boxed",
          len(re.findall(r'create policy "(?:incidents_anon_update_drill|drills_anon_update)"[^;]*interval \'2 hours\'', sql, re.S)) == 2)
    check(f"{label}: no grant all",
          "grant all on all tables" not in sql and "grant all on all sequences" not in sql)
    check(f"{label}: anon update is column-limited",
          "grant update (status, hospital_id, severity, timeline) on public.incidents to anon" in sql and
          "grant update (meta) on public.drill_logs to anon" in sql)
migration = read("supabase/phase3-privacy.sql")
check("phase3 migration revokes the broad grants and re-applies the narrow ones",
      "revoke all on all tables" in migration and
      "grant update (meta) on public.drill_logs to anon" in migration)
check("verify.sql covers the privacy hardening",
      all(t in read("supabase/verify.sql") for t in
          ("profile_read_requires_consent", "no_anon_cost_writes", "anon_updates_time_boxed")))
check("verify.sql covers phase 2 checks", "profiles_not_anon_readable" in read("supabase/verify.sql"))

# --- backend feature surface ---------------------------------------------------
backend = read("assets/js/backend.js")
for token in ("syncEnterHospital", "syncIncidentStatus", "syncDrillCreated",
              "syncProfileNow", "syncCostNow", "flushOutbox", "syncRemoteIncidents",
              "gl.outbox.v1", "signIn", "is_drill: true"):
    check(f"backend.js contains {token}", token in backend)
check("backend never references service_role key usage",
      "service_role" not in backend or "never" in backend.lower())
check("incident payload sends placeholders, not medical details",
      "DRILL_NOTES" in backend and "roundCoord(sc.location.lat)" in backend and
      "patient_name: 'Drill patient'" in backend)
check("no anon delete policy on drill_logs",
      all('create policy "drills_anon_delete"' not in read(f)
          for f in ("supabase/schema.sql", "supabase/phase2.sql")))

store = read("assets/js/store.js")
for token in ("hydrateRemoteIncident", "applyRemoteStatus", "mergeRemoteDrills",
              "applyRemoteProfile", "incidentLocalRef"):
    check(f"store.js contains {token}", token in store)

# --- single-file build is fresh -----------------------------------------------
# The single-file HTML is generated and gitignored, so a fresh clone does not
# have it. Build it on demand (pure standard library) instead of failing.
if not (ROOT / "Setu-single-file.html").exists():
    import subprocess
    subprocess.run([sys.executable, str(ROOT / "tools" / "build_single_file.py")],
                   check=True, capture_output=True)
single = read("Setu-single-file.html")
check("single-file inlines local scripts", '<script src="assets/' not in single)
check("single-file inlines local stylesheets", not re.search(r'<link[^>]*href="assets/[^"]*\.css', single))
check("single-file includes backend sync", "syncEnterHospital" in single and "gl.outbox.v1" in single)
check("index.html loads the crash sensor", "assets/js/sensor.js" in index)
check("single-file includes the crash sensor", "GL.sensor" in single)
check("single-file includes the labs modules", "GL.voice" in single and "GL.haptics" in single and "GL.wakeLock" in single)
check("sensor test page exists", (ROOT / "tests" / "sensor-tests.html").exists())
check("heavy view scripts load on demand", index.count("data-lazy") >= 7)
check("single-file has no inert script blocks", not re.search(r'<script[^>]+type="text/plain"', single))
check("single-file keeps the view loader", "GL.loadView" in single)
viewport = read("tests/viewport-check.html")
check("viewport check exists and targets the app",
      "../index.html" in viewport and "scrollWidth" in viewport and "cinematic3d" in viewport)
check("narrow screens let section headers wrap",
      re.search(r"@media \(max-width: 520px\).*?\.section-head\s*\{[^}]*flex-wrap:\s*wrap", read("assets/styles.css"), re.S) is not None)

# --- share zip ------------------------------------------------------------------
zip_path = ROOT / "dist" / "Setu-share.zip"
if zip_path.exists():
    names = zipfile.ZipFile(zip_path).namelist()
    needed = {"index.html", "assets/js/backend.js", "assets/js/config.js",
              "assets/js/sensor.js", "labs/haptics.js", "supabase/schema.sql",
              "supabase/phase2.sql", "README.md"}
    check("share zip contains current app + backend", needed.issubset(set(names)),
          "missing: " + ", ".join(sorted(needed - set(names))))
else:
    print("SKIP share zip  (generated artifact: run tools/build_all.py)")

# --- PWA / phone app -------------------------------------------------------------
import json
manifest_path = ROOT / "manifest.webmanifest"
check("manifest.webmanifest exists", manifest_path.exists())
if manifest_path.exists():
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    check("manifest is standalone PWA", manifest.get("display") == "standalone" and manifest.get("name"))
    icon_missing = [i["src"] for i in manifest.get("icons", []) if not (ROOT / i["src"]).exists()]
    check("manifest icons exist", not icon_missing, ", ".join(icon_missing))
    sizes = {i.get("sizes") for i in manifest.get("icons", [])}
    check("manifest has 192 + 512 + maskable", {"192x192", "512x512"} <= sizes and
          any(i.get("purpose") == "maskable" for i in manifest.get("icons", [])))
check("index.html links manifest + touch icon",
      'rel="manifest"' in index and "apple-touch-icon" in index)
check("phone-test-qr.png exists and is non-empty",
      (ROOT / "phone-test-qr.png").stat().st_size > 1000 if (ROOT / "phone-test-qr.png").exists() else False)
check("capacitor scaffolding present",
      (ROOT / "android-app" / "capacitor.config.json").exists() and (ROOT / "android-app" / "package.json").exists())

# --- crash sensor, safety and packaging ------------------------------------------
sensor = read("assets/js/sensor.js")
check("index.html loads the crash sensor", "assets/js/sensor.js" in index)
check("sensor freezes gravity during impact", "GRAVITY_FREEZE_G" in sensor)
check("sensor keeps very strong impacts", "STRONG_IMPACT_G" in sensor)
check("bystander 'Not sure' is critical", "includes('Not sure')" in store)
demo_js = read("assets/js/views/demo.js")
hospital_js = read("assets/js/views/hospital.js")
check("bystander wizard is picture-first",
      'data-action="bystander-sign"' in demo_js and 'data-action="bystander-victims"' in demo_js)
check("bystander picture icons exist",
      all(f'id="i-{n}"' in index for n in ("lying", "lungs", "trapped")))
check("store maps picture answers to victims and signs",
      "data.victims" in store and "signs.trapped" in store)
check("hospital desk shows the bystander answers",
      "bystanderAnswers" in hospital_js and "scenario.bystander" in hospital_js)
check("printable record has the exact disclaimer",
      "Prototype record, not an official PM RAHAT or police document" in demo_js)
check("printable record is print-only",
      'id="print-record"' in index and "@media print" in read("assets/styles-demo.css"))
check("printable record carries the required fields",
      all(k in demo_js for k in ("Crash time", "Location", "Alert received", "Hospital accepted", "Number injured")))
check("safety checklist has the four official steps",
      all(s in demo_js for s in ("Check your own safety first", "Call 112", "Warn approaching traffic",
                                 "Do not move the injured unless there is immediate danger")))
check("safety checklist links its first-aid source",
      "indianredcross.org/program/firstaid" in demo_js)
check("safety checklist has voice controls",
      "safety-speak" in demo_js and "GL.voice.speak" in demo_js)
check("multi-victim split is decision support with a confirm step",
      "suggestSplit" in store and "hospital-confirm-split" in hospital_js and
      "decision support" in hospital_js and "A person must confirm" in hospital_js)
check("drill-data messages follow the backend mode",
      "drillsShared" in read("assets/js/util.js") and
      "Drill data, including location and names" in read("assets/js/util.js"))
check("CSP meta present", "Content-Security-Policy" in index)
check("no inline scripts in index.html", not re.search(r"<script(?![^>]*src=)[^>]*>", index))
check("theme boot is external", "assets/js/theme-boot.js" in index)
check("view stylesheets are non-blocking", index.count("data-async-css") >= 8)
check("view stylesheets are mapped per view", index.count("data-for-view") >= 7)
check("theme boot applies async stylesheets",
      "data-async-css" in read("assets/js/theme-boot.js") and "applyViewCss" in read("assets/js/theme-boot.js"))
sw = read("sw.js")
precache_block = re.search(r"const PRECACHE = \[(.*?)\];", sw, re.S)
precached = re.findall(r"'\./([^']*)'", precache_block.group(1)) if precache_block else []
missing_precache = [p for p in precached if p and not (ROOT / p).exists()]
check("sw.js precaches the labs modules",
      {"labs/cinema-ultra.css", "labs/haptics.js", "labs/voice-guidance.js", "labs/wake-lock.js"} <= set(precached),
      ", ".join(precached))
check("sw.js precache files exist", bool(precached) and not missing_precache, ", ".join(missing_precache))
cfg_ver = re.search(r"version:\s*'([^']+)'", config)
sw_ver = re.search(r"const VERSION = 'v([^']+)'", sw)
check("service worker cache is versioned", bool(sw_ver) and bool(cfg_ver) and sw_ver.group(1) == cfg_ver.group(1),
      f"{sw_ver.group(1) if sw_ver else 'missing'} vs {cfg_ver.group(1) if cfg_ver else 'missing'}")
check("sensor regression script exists", (ROOT / "tests" / "sensor_test.py").exists())
check("unified build script exists", (ROOT / "tools" / "build_all.py").exists())
# Installables are gitignored generated artifacts: present in a built tree,
# absent in a fresh clone. Validate them only when they exist.
for label, file in (("APK", "Setu.apk"), ("EXE", "Setu.exe")):
    path = ROOT / "dist" / file
    if path.exists():
        check(label + " shipped", True)
    else:
        print("SKIP " + label + "  (generated artifact: run tools/build_all.py)")

# --- docs ------------------------------------------------------------------------
check("supabase/README.md exists", (ROOT / "supabase" / "README.md").exists())
readme = read("README.md")
check("README documents phases 2-6", "Phase 2" in readme and "drill_logs" in readme)
check("README keeps simulation disclaimer", "does not connect to real emergency services" in readme)
for section in ("Theme and problem", "Solution overview", "How it works", "Setup and run",
                "Data or components", "Results", "Demo and pitch links", "Team"):
    check(f"README section: {section}", f"## {section}" in readme)

print()
if FAILURES:
    print(f"{len(FAILURES)} check(s) FAILED")
    sys.exit(1)
print("all static checks passed")
