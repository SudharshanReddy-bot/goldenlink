# Changelog

## Post-submission fixes (2026-12-19)

### Drill run kit
- `docs/DRILL-PROTOCOL.md` now has five printable **scenario cards** (A-E, sample patients) to read aloud in both arms, and points to `docs/drill-results-template.csv` plus `tools/drill_stats.py`.
- `tools/drill_stats.py` turns the filled CSV into the medians and ready-to-paste lines for the README, the deck and the protocol page. It refuses to print anything when the sheet is empty and always labels the sample size - it never invents numbers. No drill has been run yet, so none of these numbers exist.

### Added
- GitHub Release [v1.1.2](https://github.com/SudharshanReddy-bot/goldenlink/releases/tag/v1.1.2) with the installable APK and EXE (both rebuilt from this source on 2026-12-19), linked from the README - the binaries are build outputs and were never in the repo, so a fresh clone could not install them before.
- `tests/viewport-check.html`: runs the real app in a 320 px iframe across all 8 hash routes and fails on horizontal overflow, printing the offending element's markup. It waits for webfonts before measuring, so late font swaps are not reported as overflow.
- Demo reel tooling: `tools/demo-frames.html` drives the real app into each demo state through its own store/router, and `tools/make_demo_video.ps1` captures 8 frames with headless Edge and encodes a 35 s captioned MP4 (`dist/Setu-demo.mp4`, generated; ffmpeg via `ffmpeg-static`): title card, 8 shots in the demo-script order, closing card with the 112 disclaimer and the live URL. It is a silent reel for B-roll or a storyboard; the narrated final cut (AI-generated ElevenLabs voice, 1.5 min) is in the repo at `docs/Setu-demo-narrated.mp4`.
- `tools/make_demo_intro.ps1`: builds a 20 s animated intro (title card, slow zooms on the real app frames, step labels, fades) and prepends it to the narrated reel - `dist/Setu-demo-full.mp4`, about 107 s, still under the 2-minute limit. Motion graphics over genuine frames, not a screen recording.

### Fixed
- 320 px overflow on the Impact view: the "one road · one hospital · one crew" tag could push the page to 347 px. Section headers now wrap on screens up to 520 px wide.
- Pilot cost total in `docs/IDEA-WRITEUP.md`: the old "~226,000 - 413,000 plus mounts" was built from stale sensor figures and double-stated mounts. Recomputed from the table's own numbers: sticker-only **11,000 - 13,000**, with the optional sensor **227,000 - 416,000** including software, stickers, sensors and mounts.

### Improved
- Performance pass, measured with Lighthouse 12 (headless Edge, mobile simulation). Through a gzip server the score went from **47-54 to 63-83 across runs (median 81)**:
  - Heavy view scripts (`demo`, `hospital`, `medical`, `triage`, `impact`, `lab`, `cinematic3d` + its textures/models data, `qrcode.js`) stay in `index.html` as inert data blocks (`type="text/plain" data-lazy="view"`) and load the first time the view opens via `GL.loadView`. The single-file build inlines them as normal scripts, so the loader is a no-op there.
  - View stylesheets load non-blocking (`media="print"` + `data-async-css`) and are applied per view (`data-for-view`, see below); global ones (cinema backdrop) apply at DOMContentLoaded. The web-fonts stylesheet stays render-blocking: applying it late caused a full font-metric relayout and scored worse.
  - Route-based CSS: the mapping from view to stylesheets in `index.html` was derived empirically, not guessed - `tests/css-map.html` renders each view in the real app, toggles every stylesheet off in turn and diffs full computed-style fingerprints (transitions frozen, unstable properties discarded). Run at 1280 px and 320 px. Result: `demo` needs only its own file, `medical` needs demo+hospital+medical, `triage` needs demo+medical+triage, `impact`/`hospital` share hospital+impact, `cinematic3d` needs cinematic3d (+ the global cinema file), and `overview` needs none. Deep-link screenshots of all 8 views match the all-CSS reference.
  - The intro is 2.2 s instead of 4.9 s (same beats, compressed timeline; exit 450 ms). Its pulse precomputes arc points and moves via `transform`; the progress bar uses `scaleX`, the horizon animates `translateY`, and the title letters no longer animate `blur` - all compositor-friendly.
- `tools/build_single_file.py` inlines script tags that carry extra attributes (the lazy data blocks).

### Verified (headless Edge, this machine)
- Browser suites re-run: Supabase **45/45**, local **9/9**, sensor **31/31**; `supabase-ui.html` boots and renders.
- 320 px viewport check: **8/8 routes fit**. The previous "unverified" note for 320 px no longer applies.
- `tests/check_project.py`: all checks pass, now including the viewport check and the header-wrap rule.
- Deep links to all 8 views render identically with the lazy loader and the per-view CSS (screenshots compared against the pre-change captures; the medical QR was checked in the DOM).
- Lighthouse 12 final numbers, gzip server: performance **83, 63, 81** (median **81**), accessibility **100**, SEO **100**, best practices **96** (only deduction: very small text sizes). FCP ~1.5-3 s, LCP ~3.4 s, TBT 0-1.2 s, CLS 0.

### Tried and not kept
- `defer` on the app scripts: better FCP/Speed Index but worse TBT and LCP, no score gain (47-54 baseline vs 42-46).
- Applying async CSS at idle after first render: LCP improved to ~5 s but CLS rose to 0.034 from the late restyle, and TBT barely moved.
- Making every stylesheet render-blocking: FCP fell back to ~4.6 s and performance to 48-51.
- A first naive per-view CSS attempt was reverted (triage lost styling on a deep link because it uses `.form-section__title` from `styles-medical.css`); it was only re-done after the dependency map above proved the real mapping.

### Server finding: the 70 target needs a compressed host
- Python's `http.server` sends every asset uncompressed, which cost about 25 Lighthouse points. Through a gzip server (`tools/serve.py`, stdlib, now in the repo) the same build scores 63-83 (median 81) instead of 53-58. Lighthouse's own "uses-text-compression" audit had estimated ~3.1 s of savings.

### Known caps
- TBT varies a lot between runs (0-1.2 s on the same build): one-time style work and boot scripts are long tasks, and headless timing on this machine is noisy.
- All numbers are from localhost with Lighthouse mobile simulation; the deployed host has not been re-measured.

### Docs
- README: pitch deck links point at `docs/pitch-deck.pdf` (the demo video link is still a placeholder).

## Submission polish - IIT Madras Road Safety Hackathon 2027

### Added
- Picture-only bystander report: large tap tiles for victim count and for unconscious, heavy bleeding, breathing trouble and trapped - usable without reading; the hospital desk shows the answers.
- One-page printable crash record (crash time, location, alert received, hospital accepted, number injured) labelled "Prototype record, not an official PM RAHAT or police document".
- Voice-enabled four-step safety checklist (own safety, call 112, warn traffic, don't move the injured unless in danger), sourced to Indian Red Cross first-aid guidance with no other medical advice.
- Capacity-aware multi-victim split suggestion across hospitals from sample free-bed data, labelled decision support and requiring a person to confirm it.
- `tools/build_all.py`: one build for forward-slash ZIPs, single-file HTML, EXE and APK, with SHA-256 sums and a hard failure if any package lacks `sensor.js`. `supabase/` is now inside both ZIPs.
- Version label in the footer (`GL_CONFIG.version`), versioned service-worker cache, and a build check that they match.
- Sensor lab view: 60 s recording, peak + stop signature, CSV export (device or labelled sample).
- Judge mode: a five-step guided path (crash, alert, accept, ambulance, triage).
- Evidence additions: linked sources, field-notes template, 10-drill manual-vs-app protocol CSV, method/conditions columns in the drill CSV.
- `docs/screenshots/` (real app captures), `docs/REPO-GUIDE.md`, `docs/RELEASE-NOTES-v1.0.0-hackathon.md`, `PITCH-MATERIAL.md`, `CHANGELOG.md`.
- Content-Security-Policy, delete-all-data button, opaque QR card ID, and a short threat model in the README.

### Changed
- Crash sensor: gravity frozen during impact (hits just above the threshold are no longer absorbed); very strong impacts (about 6 g+) bypass the walking-speed gate; moderate no-GPS impacts need 1500 ms of stillness; a known GPS speed decides the stop even while the phone jitters; GPS coordinates ride on the crash card and in the incident/drill payloads.
- Hospital ops snaps to the hospital that received the alert (once per alert).
- Impact page separates your runs from seeded sample runs.
- Bystander "Not sure" answers are treated as RED.
- Android manifest declares fine/coarse location; Capacitor requests the runtime permission and grants the WebView prompt.
- README restructured with the requested sections; `android-app/README.md` updated; `webDir` slimmed to `android-app/www`.

### Verified
- Browser suites: Supabase **45/45**, local **9/9**, sensor **31/31** (70 assertions).
- `tests/sensor_test.py` (**synthetic scenarios**, stubbed DeviceMotion/GPS, not real crash recordings): **6/6 crash scenarios, 0 misses**, 1 false alarm (dropped phone, flagged as free fall; cap 1); `--replay` takes a CSV or a folder of real recordings and reports which ones trigger. Detection only runs while the app is open.
- `tests/check_project.py`: all checks pass (75+).
- Lighthouse: accessibility **100**, best practices **100**, SEO **100**.
- Offline reload from the service-worker cache with the server stopped; the Supabase suite covers the offline outbox.
- Supabase against a **live project** (2026-12-12): 4 hospitals read; anon drill incident insert -> accept -> read; drill_logs insert/delete; cost_settings read; a demo drill alert was accepted at the desk in ~12 s (`GL-47F899A5`).

### Still unverified
- **Lighthouse performance** (the available auditor does not produce a performance score) and **horizontal overflow at a real 320 px viewport** (no viewport emulation here).
- **Physical phone install** and the Capacitor bridge under the new CSP (the APK was built but not run on a handset in this session).
- **Real CSV recordings** (only the synthetic fixture was replayed).
- **EXE SmartScreen** and **APK sideload** prompts on a clean machine.
- **Clinical validity** of the triage rules and any **real-world impact** (no user study, partner or hospital data).

## v1.1.0 - hackathon hardening pass

### Source of truth
The APK's `assets/public` and this source tree were compared by SHA-256 before the pass: `index.html`, `sensor.js`, `backend.js`, `config.js`, `store.js`, `demo.js`, `sw.js` and the manifest were byte-identical. The tree, not the older ZIP/single-file/EXE, was used as the source of truth.

### Changed
- **One build**: `tools/build_all.py` produces the forward-slash ZIPs, single-file HTML, EXE and APK from one tree, refuses a package without `sensor.js`, and writes `dist/SHA256SUMS.txt`. Both ZIPs now include `supabase/`.
- **Version label**: `GL_CONFIG.version = 1.1.0`, shown in the app footer; `sw.js` cache is `goldenlink-v1.1.0` and the build fails if they diverge.
- **Crash sensor** (`assets/js/sensor.js`):
  - gravity estimate frozen during an impact, so a hit just above the threshold is not absorbed;
  - very strong impacts (about 6 g+) are not gated by the walking-speed filter;
  - no-GPS moderate impacts need 1500 ms of stillness (900 ms for peaks ≥ 4 g);
  - a known GPS speed now always decides: stop or a real speed drop, even while the phone jitters;
  - free-fall prelude and rotation rate are recorded and logged.
- **Android**: `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` added; Capacitor's WebView chrome client requests the runtime permission and grants the geolocation prompt. Detection is documented as app-open only.
- **GPS on the crash card**: coordinates and accuracy ride in the alert, the trigger bar (Maps link), the cancel window, the Supabase incident `location.position`, drill `meta.location` and the drill CSV.
- **Tests**: `tests/sensor_test.py` (V8 via py-mini-racer) checks 6 crash scenarios (0 misses required) and 5 non-crash scenarios with a stated cap of 1 false alarm, writes `sensor-test-results.md`, and replays Phyphox/Sensor Logger CSVs (`--replay`). `tests/fixtures/synthetic_crash.csv` is a labelled synthetic fixture, not a real recording.
- **Sensor lab**: new view - record 60 s, peak + stop signature, CSV export, labelled sample recording.
- **Judge UX**: Judge mode (5-step guided path), Hospital ops snaps to the receiving hospital once per alert, Impact page splits your runs from sample runs.
- **Safety/privacy**: opaque QR ID only, "Not sure" answers are RED, strict CSP in `index.html` (theme boot moved to a file), delete-all-data button, threat model in the README.
- **Offline**: versioned service-worker cache; verified by stopping the server and reloading - the app rendered from cache with no console errors.
- **Evidence**: linked sources, field-notes template, 10-drill manual-vs-app protocol with CSV template, method/conditions columns in the drill CSV.
- **Docs**: README rewritten with the requested sections; `PITCH-MATERIAL.md` has the 2-minute script, shot list and 10-slide deck; `DEPLOY-PHONE.md` covers PWA/APK.

### Verified
- Browser suites: Supabase **31/31**, local **8/8**, sensor **31/31**.
- `tests/sensor_test.py`: **6/6 crashes, 0 misses**, 1 false alarm (the known dropped-phone case, within the cap), replay of the synthetic fixture triggers.
- Static checks (`tests/check_project.py`): all pass.
- Lighthouse: accessibility **100**, best practices **100**, SEO **100**.
- All 7 views render with no console errors on the mock backend.

### Still unverified
- **Lighthouse performance** (the available auditor does not measure it) and **no horizontal overflow at a real 320 px viewport** (no viewport emulation available here; only CSS inspection).
- **Real phone behaviour**: the desktop browser denies motion permission, so the sensor was verified with synthetic `devicemotion` events, not a physical accelerometer. The APK was not installed on a physical phone in this session.
- **Real CSV recordings**: only the synthetic fixture was replayed; no Phyphox/Sensor Logger recording from a real ride is included.
- **Supabase against a real project**: the suites use an in-memory mock; RLS was statically checked, not exercised on a live Postgres.
- **EXE SmartScreen and APK sideload prompts** on a clean machine.
- **Capacitor's native bridge under the new CSP on a physical device** (it injects via `evaluateJavascript`, which is normally exempt from CSP, but this was not tested on a phone).
- **Clinical validity**: triage rules are demo rules, not validated.
- **Real-world impact**: no user study, interview or hospital partner; figures in the app are MoRTH population statistics, and all app drills are sample/sandbox data.
