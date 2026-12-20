# Setu (repo: goldenlink)

![IIT Madras Road Safety Hackathon 2027](https://img.shields.io/badge/IIT%20Madras-Road%20Safety%20Hackathon%202027-8a2be2)
![Theme 3](https://img.shields.io/badge/Theme%203-Emergency%20Care%20that%20Saves%20Crash%20Victims-c0392b)
![Prototype](https://img.shields.io/badge/status-hackathon%20prototype-f2c14e)
![License](https://img.shields.io/badge/license-MIT-2ea44f)

**IIT Madras Road Safety Hackathon 2027 - Theme 3: Emergency Care that Saves Crash Victims**

- **Demo video:** [`docs/Setu-demo-narrated.mp4`](docs/Setu-demo-narrated.mp4) - final cut, 1.5 min, narrated with an AI-generated voice (ElevenLabs).
- **Pitch deck:** [`docs/pitch-deck.pdf`](docs/pitch-deck.pdf)
- **Live HTTPS demo:** <https://sudharshanreddy-bot.github.io/goldenlink/>
- **Installable builds (APK, EXE):** <https://github.com/SudharshanReddy-bot/goldenlink/releases/latest>
- **Submission package (Google Drive):** <https://drive.google.com/drive/folders/1Is8Rbb5V6lHWVqe7WScgjh_DMu3PT1hp>
- **Team name:** Invictus
- **Team members:** Sudharshan, Rohit, Aneesh, Ibrahim

**Crash victims lose the golden hour to a manual handoff: the victim may be unconscious, the caller is a stranger, and the hospital hears only when the ambulance arrives.**
**Setu is a crash-to-care alert that carries the victim's location, medical card and injury level to the nearest trauma-ready hospital, even when the victim cannot speak.**

> **This is a hackathon prototype and a simulation.** It does not connect to real emergency services - not 112, PM RAHAT, hospitals or ambulances - and it never places a real call or dispatches help. In a real emergency, call **112**. Every hospital, person and drill in the app is **sample** data.

## Theme and problem

Road crashes in India kill and injure people in numbers that overwhelm the response chain. The "golden hour" after trauma is when care matters most, yet the handoff between a crash and a treating hospital is mostly manual: someone calls 112, describes a location, and the hospital learns about the patient only when the ambulance arrives.

The project targets the coordination gap, not medical care: how to get the right hospital, the right blood group, allergies and the number of injured people to the right place faster, and how to keep going when the victim is unconscious and the caller is a stranger.

Figures shown in the app come from MoRTH's *Road Accidents in India 2024* and were checked against the report (see [`docs/IDEA-WRITEUP.md`](docs/IDEA-WRITEUP.md)). They are population statistics, not results of this project.

## Solution overview

**The pitch is the handshake, not the sensor.** Phones already detect crashes (Google Pixel car-crash detection, Apple Crash Detection), and Setu does not claim to beat them. The missing link is what happens after detection: the medical card, the hospital accept/pass, and capacity-aware routing. The sensor here is a demo-grade trigger that lets the whole loop run end to end.

Setu is one loop with a human at every dangerous step:

1. **Detect** a crash from phone motion (impact + stop signature) or a bystander report - the bystander flow is picture-first: big tap icons for people hurt, unconscious, heavy bleeding, breathing trouble and trapped, so it works without reading.
2. **Hold** a 20-second cancel window: the rider can stop a false alarm with one tap.
3. **Alert** the nearest trauma-ready hospital with the medical card, GPS position and people count.
4. **Handshake**: the hospital accepts or passes; a silent hospital is passed automatically after 20 seconds.
5. **Respond**: ambulance en route, bay prepared, card opened before the doors open.
6. **Learn**: every accepted run is logged for the Impact & evidence page (sample runs are kept separate), and the live run can be printed as a one-page crash record - labelled a prototype record, not an official PM RAHAT or police document.

What it deliberately does not do: diagnose, treat, dispatch an ambulance or replace a clinician or 112. Those are stated in the app and on this page.

Before helping, the sandbox also offers a voice-enabled safety checklist - check your own safety, call 112, warn approaching traffic, and don't move the injured unless there is immediate danger - based on Indian Red Cross first-aid guidance, with no other medical advice.

For a crash with several victims, the receiving desk shows a capacity-aware split suggestion (which hospital could take how many people, from sample free-bed data). It is labelled decision support and a person must confirm it - nothing is dispatched automatically.

**Where this plugs in:** Setu is meant to sit *beside* the existing 112 / PM RAHAT chain, not replace it - the receiving desk is a coordination layer for a trauma center that carries the same facts a 112 call already gathers (location, medical card, people hurt) as a structured handshake instead of a voice description. The first pilot partner would be a **single trauma center** (one road, one hospital, one crew) running the 10-drill protocol in `docs/DRILL-PROTOCOL.md`; a **district ERSS desk** is the second option. Neither integration exists today - both would need the ERSS/PM RAHAT authorities and hospital sign-off.

Deployment idea, measurable outcome, cost assumptions and privacy limits: [`docs/IDEA-WRITEUP.md`](docs/IDEA-WRITEUP.md).

## Screenshots

| Crash alert | Hospital handshake | Triage console |
| --- | --- | --- |
| ![Crash alert with the 20-second cancel window and GPS chip](docs/screenshots/crash-alert.png) | ![Trauma desk accepting the incoming alert](docs/screenshots/hospital-handshake.png) | ![Two-stage triage console](docs/screenshots/triage.png) |

Captured from the running app. All people, hospitals and drills are sample data; this is a simulation.

## How it works

```
┌──────────────────────────── PHONE / BROWSER ────────────────────────────┐
│  DeviceMotion ─► sensor.js            Bystander wizard ─┐                │
│  (impact + stop signature,            Medical ID card ──┤                │
│   GPS speed, cooldown)                                  ▼                │
│                                            store.js scenario engine     │
│  20s cancel window ◄────────────────────── (phases, auto-pass,          │
│        │                                    ambulance, triage)          │
│        ▼                                         │                      │
│  views/demo.js  (field view)                     │                      │
│        │ accept / pass / timeout                  │                      │
│        ▼                                         ▼                      │
│  views/hospital.js ───────────► views/triage.js   (pre-arrival notice)   │
│        │                                                                │
│        ▼                                                                │
│  drill log ─► views/impact.js (metrics, CSV) ◄─ views/lab.js (recording) │
└──────────────────────────────┬──────────────────────────────────────────┘
                               │ optional: anon key + RLS, drill rows only
                               ▼
                  backend.js ─► Supabase (Postgres + Auth + RLS)
                  hospitals · incidents · drill_logs · medical_profiles · cost_settings
```

**Crash sensor** (`assets/js/sensor.js`, phone accelerometer via `DeviceMotion`)
- Tracks gravity, then looks at dynamic acceleration.
- A run starts only on **impact + stop signature**: 900 ms of sustained quiet (1500 ms for moderate impacts without GPS), or a GPS speed drop (≥ 25 km/h before, then < 8 km/h or a 15 km/h drop).
- A known walking speed (< 10 km/h) filters ordinary bumps, but a hit of about 6 g or more still gets through. The gravity estimate is frozen during an impact so the displayed threshold is the effective one.
- Free-fall before impact is flagged as "possible dropped phone"; rotation rate is logged with the impact.
- Detection runs only while the app is open.

**Scenario engine** (`assets/js/store.js`) holds phases, the 20-second windows, auto-pass, ambulance progress, triage and persistence.

**Hospital handshake** (`assets/js/views/hospital.js`) is the receiving desk: accept, decline, bays, pre-arrival notices.

**Optional backend** (`assets/js/backend.js` + `supabase/`): a Supabase adapter for drill incidents, hospital directory, drill logs (`drill_logs`), cost settings and consent-gated medical-profile sync, with an offline outbox. Without configuration the app runs fully local. Backend Phase 2 (incident sync), Phase 3 (hospital acceptance), Phase 4 (drill logs), Phase 5 (profile sync) and Phase 6 (cost) are documented in `supabase/README.md`.

**Offline/PWA**: installable manifest, icons and a versioned service-worker cache (`sw.js`). Same-origin GETs are cached network-first and served from cache when offline.

**Where data lives**: app state is in `localStorage` (`gl.profile.v1`, `gl.drills.v1`, `gl.stats.v1`, `gl.cost.v1`, `gl.theme.v1`, `gl.sensor.v1`, plus `gl.outbox.v1` for queued writes), and the shipped `config.js` is connected to a shared Supabase demo project, so drill rows sync there. Synced rows never carry real medical details: patient name, age, blood group and notes are drill placeholders, and GPS is rounded to about 1 km.

## Setup and run

**Hosted HTTPS link (recommended for phones)**
1. Unzip `Setu-webapp.zip` (deploy bundle) or use the project folder.
2. Drag it onto <https://app.netlify.com/drop> (or any static host).
3. Open the HTTPS URL on the phone. Install from the browser menu ("Install app" on Android, Share → Add to Home Screen on iPhone).
   HTTPS is required for motion sensors, geolocation and PWA install.

**Local server**
```powershell
py tools/serve.py
```
Open <http://localhost:8765/index.html>. `tools/serve.py` gzips text responses like a real static host; `py -m http.server 8765` also works but sends everything uncompressed (Lighthouse then scores the server, not the app - about 25 points lower). The browser test pages live under `/tests/` and also need the server.

**Install packages (APK and EXE)**
- Download `Setu.apk` or `Setu.exe` from the [latest GitHub release](https://github.com/SudharshanReddy-bot/goldenlink/releases/latest) - the binaries are build outputs and are not in the repo.
- **Android:** copy the APK to the phone, tap it, allow "install unknown apps". Package `app.goldenlink.demo`, minSdk 22, targetSdk 34.
- **Windows:** double-click the EXE. It extracts the app to `%LOCALAPPDATA%\Setu` and opens it in an Edge app window. It is unsigned, so SmartScreen may show "Windows protected your PC" - choose **More info → Run anyway**.
- Rebuild with `powershell -ExecutionPolicy Bypass -File tools/build_apk.ps1` (toolchain: `android-app/README.md`) or `py tools/build_desktop.py` (needs `py -m pip install pyinstaller`).

**Optional Supabase**
1. Create a project at <https://supabase.com>.
2. Run `supabase/schema.sql`, then `supabase/seed.sql` in the SQL editor.
3. Paste the project URL and the public anon key into `assets/js/config.js`.
4. Reload. See `supabase/README.md`. Never paste a `service_role` key into the browser bundle.
   Phone → laptop walkthrough (timestamps, RLS check, mobile data): [`docs/TWO-DEVICE.md`](docs/TWO-DEVICE.md).

**Tests**
```powershell
py tests/check_project.py                 # static security/structure checks
py tests/sensor_test.py --replay tests/fixtures/synthetic_crash.csv
# with the server running: tests/supabase-tests.html, tests/local-tests.html,
# tests/sensor-tests.html, tests/supabase-ui.html, tests/viewport-check.html
```

**One build for every package**
```powershell
py tools/build_all.py            # ZIPs, single-file HTML, EXE, APK + SHA-256
py tools/build_all.py --skip-apk  # quick
```
Artifacts and `dist/SHA256SUMS.txt` land in `dist/`; the single-file HTML stays at the project root. The installables (APK/EXE/ZIPs) are generated and gitignored, so a fresh clone contains only the source. Repository layout, artifact cleanup and push commands: [`docs/REPO-GUIDE.md`](docs/REPO-GUIDE.md). A 10-drill manual-call-vs-Setu protocol is in [`docs/DRILL-PROTOCOL.md`](docs/DRILL-PROTOCOL.md).

## Tech stack and models

| Layer | Used |
| --- | --- |
| Frontend | Vanilla HTML, CSS and JavaScript (no framework), inline SVG maps and icon sprite, hash routing |
| Phone APIs | `DeviceMotion` (accelerometer + rotation rate), `Geolocation` (position + speed), PWA manifest/service worker |
| Backend (optional) | Supabase: Postgres, Auth, Row Level Security; REST via `fetch` |
| Packaging | Capacitor 6 + Android SDK 34 (APK), PyInstaller (Windows EXE), Netlify/any static host (PWA) |
| Tooling | Python standard library build/test scripts; `py-mini-racer` (V8) for the sensor regression |

**AI/ML models: none.** The crash detector is a transparent rule set - impact
threshold, stop signature or GPS speed drop, cooldown, free-fall flag - informed
by published crash- and fall-detection work, not a trained model. The triage
console is rule-based demo decision support. No model was trained on patient
data, and none is claimed.

## Responsible design, privacy and attributions

- **Human in the loop**: a 20 s cancel window before anything is sent; a human at the hospital accepts or passes; the app never diagnoses or treats.
- **Data minimisation**: the medical QR is an opaque card ID. Bystanders see critical fields only. Cloud profile sync is signed-in, consent-gated and owner-only (RLS). Anonymous backend access is limited to `is_drill = true` rows (read/create/update only), which carry placeholder patient details and GPS rounded to about 1 km.
- **No real data**: every hospital, person and drill is sample data; the app never connects to 112, PM RAHAT, hospitals or ambulances, and says so on every screen.
- **User control**: consent toggles, "Delete all app data", local-first storage, exportable drill CSV.
- **Security**: strict Content-Security-Policy, escaped user text, no secrets in the bundle. The short threat model is in the [Data or components](#data-or-components) section.
- **Accessibility**: keyboard skip link, focus-visible outlines, reduced-motion support, `aria-live` updates, Lighthouse accessibility 100.

**Open-source attributions**: QR Code Generator for JavaScript © 2009 Kazuhiko Arase (MIT, `assets/qrcode.js`); Capacitor © Ionic (MIT); PyInstaller (GPL-2.0 with the standard bundled-app exception); Supabase (Apache-2.0); py-mini-racer (MIT); Google Fonts - Inter, Instrument Serif, JetBrains Mono, Sora (SIL OFL); **Kenney Car Kit (CC0)** for the vehicle 3D models (`assets/models/`); **Poly Haven "Asphalt 02" (CC0)** for the road texture. Icons are custom inline SVG. Road-safety figures belong to MoRTH, *Road Accidents in India 2024*.

## Data or components

**Sample data (clearly labelled in the app)**
- Hospitals, response times, bays, blood stock: **sample**, illustrative.
- People and medical cards: **sample** people.
- Seeded drill runs: tagged **sample** and shown separately from your real runs on the Impact page.
- The Sensor lab's "sample recording" is a synthetic waveform, labelled `sample` in its CSV.

**Components**
- Frontend: vanilla HTML/CSS/JS, no framework, no runtime dependencies. QR library bundled (`assets/qrcode.js`). Google Fonts is the only external asset (falls back to system fonts offline).
- Views: overview, live demo, hospital ops, medical ID, triage, sensor lab, impact & evidence, and a cinematic 3D replay (the last one is an extra, not part of the core loop).
- Backend (optional): Supabase (Postgres + Auth + Row Level Security). SQL in `supabase/`.
- Packaging: Capacitor 6 + Android SDK 34 for the APK; PyInstaller for the EXE.
- Test tooling: `py-mini-racer` (V8) for `sensor_test.py`; browser suites need only a static server.
- Naming: the product is **Setu**; the repository and deployment are still `goldenlink` (historical) and browser storage keys use the `gl.` prefix.
- Health/medical content is demo decision-support, not validated clinical rules.

### Threat model (short)

Assets: the medical profile (blood group, allergies, medicines, conditions, contacts) and the drill log.

- **Malicious input**: every user-entered value is escaped (`esc`) before it reaches `innerHTML`; the CSP forbids inline and third-party scripts. Remote rows (Supabase) are rendered through the same escaping.
- **XSS / script injection**: Content-Security-Policy in `index.html` (`default-src 'self'`, no inline scripts; the single-file share build relaxes only `script-src` because its scripts are inlined by definition).
- **Over-sharing**: the medical QR is an opaque card ID only. Cloud profile sync is owner-only (RLS), consent-gated and signed-in only. Bystanders see critical fields only.
- **Unauthorised backend access**: RLS on every table; anonymous access only to `is_drill = true` rows (placeholder details, ~1 km GPS); staff reads are hospital-scoped. Never real patient data in drill rows.
- **Device theft / shared browser**: data is in `localStorage` (not encrypted). Medical ID has a **Delete all app data** button. A real deployment needs device encryption and re-authentication.
- **Out of scope**: a compromised device or browser, a malicious hospital insider, and the actual emergency dispatch network (not integrated).

## Results

**Evidence status:** 6 two-device live runs (Setu arm only); the manual-vs-Setu comparison is not yet done. Hospitals and people are sample data.

Verified in this repository:
- Browser suites, all passing: Supabase backend **45/45**, local mode **9/9**, crash sensor **31/31**.
- 320 px viewport: all **8 views** fit without horizontal overflow (`tests/viewport-check.html` runs the real app in a 320 px iframe and reports any overflowing element).
- Static checks (`tests/check_project.py`): all passing (security, RLS, package contents).
- Sensor regression (`tests/sensor_test.py`, **synthetic scenarios** - stubbed DeviceMotion/GPS, not real crash recordings): **6/6 crash scenarios detected, 0 missed**, false alarms within the stated cap of 1 (the dropped-phone case is flagged as free fall and protected by the cancel window). Replaying a folder of recordings reports which ones trigger; the synthetic fixture triggers. Detection only runs while the app is open.
- Two-device live runs (phone crash alert to the laptop hospital desk, **6 runs**, timestamps recorded by the app itself): median crash to desk **20.2 s** (this includes the 20 s cancel window), median desk to accept **7.8 s** (range 3-35 s). Setu arm only - no manual-call comparison was run, and these are sandbox runs, not emergency response. Times above 20 s are possible by design: the desk window only starts when the laptop receives the alert (up to 4 s of polling delay), and a silent hospital is auto-passed after 20 s while the next hospital gets a fresh window, so the 35 s maximum spans more than one window. The export does not record the per-hospital chain, so it cannot say which part dominated in that single run.
- All 8 views render without console errors (browser sweep).
- Lighthouse 12 (headless Edge, 2026-12-19), served with gzip (`tools/serve.py`): **performance 63-83 across runs (median 81)**, **accessibility 100, SEO 100, best practices 96** (the only deduction is very small text sizes). FCP ~1.5-3 s, LCP ~3.4 s, TBT 0-1.2 s, CLS 0. View scripts load on demand, view CSS is applied per view (the mapping was derived empirically with `tests/css-map.html`), and the intro runs 2.2 s with compositor-friendly animations - the first measurement, before those changes, was 47-54. Without compression (`py -m http.server`) the same app scores 53-58, because every text asset is sent raw.
- Keyboard order starts with the skip link and every focused control has a visible outline.
- Packages: Windows EXE and Android APK built from the same source tree.

Honest limits:
- No integration with 112, PM RAHAT or any hospital; no real ambulance.
- Phone-based crash detection is heuristic and depends on phone placement; it is not a certified crash detector.
- Clinical triage rules are demo rules, not validated.
- Time and outcome figures are from the sandbox, not real emergency response.
- Lighthouse performance is 63-83 through a gzip server (median 81) and 53-58 through an uncompressed one; TBT varies a lot between runs (0-1.2 s), and nothing has been re-measured on a deployed host (see `CHANGELOG.md`).

## Demo and pitch links

- Demo video: [`docs/Setu-demo-narrated.mp4`](docs/Setu-demo-narrated.mp4) - 1.5 min final cut with an AI-generated voice (ElevenLabs)
- Pitch deck: [`docs/pitch-deck.pdf`](docs/pitch-deck.pdf)
- Submission package (video, deck, idea PDF and repo ZIP): <https://drive.google.com/drive/folders/1Is8Rbb5V6lHWVqe7WScgjh_DMu3PT1hp>
- Idea submission PDF on Drive: <https://drive.google.com/file/d/1FeF_hbxdWRbbOwQZqITdmOcp3XQI9Ric/view>
- Pitch deck PDF on Drive: <https://drive.google.com/file/d/1rSFzAqxtDAFWtj7eNtxoYPrtexcK8Jzj/view>
- PoC repository ZIP on Drive: <https://drive.google.com/file/d/1IRMGFQyuKAIktFG1e95rig0yc4uQI0vF/view>
- Demo video on Drive: <https://drive.google.com/file/d/1Bs-NagWF6_FtEmFeB_SXeirDDZ0sDqvd/view>
- Live demo: <https://sudharshanreddy-bot.github.io/goldenlink/>
- 2-minute script and shot list: `PITCH-MATERIAL.md`

## Team

- Team name: Invictus
- Members: Sudharshan, Rohit, Aneesh, Ibrahim

Built as a static prototype around the 112 & PM RAHAT ecosystem. Not affiliated with any government body or hospital.
