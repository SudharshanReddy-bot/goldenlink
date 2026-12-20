# Setu pitch material

**2-minute demo script, shot list and a 10-slide deck.**
Placeholders are marked `[ ]`. Nothing here claims a real 112/PM RAHAT integration.

Submission package (video, deck, idea PDF and repo ZIP): <https://drive.google.com/drive/folders/1Is8Rbb5V6lHWVqe7WScgjh_DMu3PT1hp>

## 2-minute demo script

| Time | What to say | What is on screen |
| --- | --- | --- |
| 0:00-0:20 | "In India, a crash victim's biggest enemy is often the handoff. The victim cannot speak, the caller is a stranger, and the hospital learns about the patient when the ambulance arrives. 112 is the real safety net; we do not replace it. We shorten the coordination gap around it." | Title slide, then the crash-to-care map on the Overview page. |
| 0:20-0:40 | "This is Setu. A crash is detected on the phone: impact plus a stop signature, not one bump. The rider gets 20 seconds to cancel a false alarm." | APK on a phone (or the laptop sensor panel). Press **Simulate jerk** / shake a phone gently. Show the countdown. |
| 0:40-1:00 | "If nobody cancels, the alert goes to the nearest trauma-ready hospital with the medical card, the number of people and the GPS position. The hospital accepts or passes; a silent hospital is passed automatically." | Laptop: Live demo → Hospital ops. Click **Accept & prepare**. Point at the GPS chip. |
| 1:00-1:20 | "The bay is prepared, the blood group and allergies are already open, and the ambulance handoff is tracked. Bystanders can file the same report without registering, and unknown answers are treated as critical." | Ambulance strip, then the bystander wizard (one "Not sure" answer → RED). |
| 1:20-1:40 | "Every run is logged, sample data is kept separate, and the sensor has a regression suite: six crash scenarios, zero misses, a capped false-alarm budget and CSV replay from a recorded test file (synthetic)." | Sensor lab + `sensor-test-results.md` + Impact page drill groups. |
| 1:40-2:00 | "We are not claiming integration with 112, PM RAHAT or hospitals, and this is not a medical device. What we built is a working coordination layer with an honest evidence trail, installable on a phone today. Next: a 10-drill pilot with one hospital." | Final slide: limits and ask. |

## Shot list

1. **Cold open (5s)**: phone on a table, app icon, tap.
2. **Overview (5s)**: the crash-to-care map and "simulation" label.
3. **Sensor (15s)**: Sensor panel, threshold 2.2g, **Simulate jerk**, countdown ring. Cut to the **cancel** button.
4. **Handshake (20s)**: Hospital ops auto-opens the receiving desk; accept; bay prepared; GPS chip and map link.
5. **Ambulance (10s)**: en-route strip, arrived state.
6. **Bystander (10s)**: wizard with one "Not sure" answer showing the RED estimate.
7. **Triage (10s)**: observations → RED/AMBER/GREEN prompt.
8. **Evidence (15s)**: Impact page, separated drill groups, source links, protocol template.
9. **Sensor proof (10s)**: terminal/`sensor-test-results.md` showing 6/6 crashes, false-alarm cap, replay.
10. **Close (10s)**: limits card + "call 112" disclaimer + QR to the hosted demo.

Never film or stage a real crash. Use the app's simulation only.

## Deck: 10 slides

1. **Title / novelty first** - "Setu: the crash card reaches the hospital before the patient." One line: crash-to-care coordination, not another dialer.
2. **Problem** - the golden hour, the unconscious victim, the stranger caller, the late hospital handoff. 112 stays the safety net.
3. **Insight** - the missing link is not detection alone, it is the *handshake*: hospital choice, acceptance, medical context and fallback.
4. **How it works** - detect → 20s cancel → alert with card + GPS → accept/pass/auto-pass → ambulance → triage → drill log.
5. **Working demo** - APK + EXE screenshots, judge-mode path, hospital desk.
6. **Sensor results** - impact + stop signature, GPS speed drop, free-fall flag, threshold presets; regression table (6/6 crash scenarios, 0 misses, false-alarm cap 1) and the known dropped-phone case.
7. **Evidence** - MoRTH 2024 headline figures (sample display in app; verify the official report), 112/PM RAHAT positioning (not integration), shock-index literature, drill protocol template.
8. **Honest limits and safety** - simulation only, no dispatch, heuristic detection, demo triage rules, privacy/RLS, delete-all-data, opaque QR.
9. **Feasibility and scale** - one road / one hospital / one crew pilot, 10 drills, cost calculator, PWA + APK + EXE, optional Supabase.
10. **Team and ask** - `[INSERT TEAM NAME]` / `[INSERT NAMES & ROLES]`, ask for a pilot partner, and `[INSERT YOUTUBE/DRIVE LINK]` / `[INSERT DECK LINK]`.

## Speaker notes

- Name: always say and write **Setu**. The repo and URL say `goldenlink` and browser storage keys use `gl.` - if a judge asks, that is legacy naming, not a second product.
- Always say "simulation" before a judge asks. The app says it everywhere.
- Lead with the handshake and the medical card, not with the accelerometer.
- Quote test results only from `sensor-test-results.md` and the suite output; do not round them up.
- If asked "does it call 112?": "No. It shows the fallback and the real 112 link; integration would need the ERSS/PM RAHAT authorities."

## Q&A rehearsal (answers you can defend)

Practice these out loud. Each answer is grounded in something in the repo; never round a number up.

**False alarms**
- "One bump is not a crash. A run starts only on impact **plus** a stop signature: 900 ms of sustained quiet (1500 ms for moderate impacts without GPS), or a GPS speed drop (25 km/h before, then under 8 km/h or a 15 km/h fall). A known walking speed under 10 km/h is filtered out, and a hit over about 6 g still gets through."
- "The rider gets a **20-second cancel window** before anything is sent, and a dropped phone is flagged as free fall."
- "Honest numbers: in the synthetic regression, 6/6 crash scenarios are detected and 1 of 5 non-crash scenarios false-alarms - the dropped-phone case, inside our stated cap of 1. The scenarios are synthetic, not real crash recordings, and the detector is not certified."

**Phone placement**
- "The detector tracks gravity per axis and looks at dynamic acceleration, so it does not depend on a particular orientation. Coupling does depend on placement - a handlebar mount is the most consistent, a pocket or hand less so - which is exactly why every trigger still goes through the cancel window and the hospital handshake."
- "Rotation rate and free fall are logged with the impact so a bad placement is diagnosable, and thresholds are user-tunable (1.2-5 g, default 2.2 g)."

**Background detection**
- "Be clear: detection runs **only while the app is open**. This is a prototype limit, not a solved problem. A production build would use an Android foreground service or the platform's own crash-detection APIs; the battery and permission cost of always-on sensing is a real design question we have not buried."
- "During an active run the wake lock keeps the screen on; that is demo-grade, not a background service."

**Data privacy**
- "Local-first: state lives in the browser's localStorage, and there is a delete-all-data button plus exportable drill CSV."
- "The medical QR is an **opaque card ID**, not the medical data. Cloud profile sync is signed-in, consent-gated and owner-only through Supabase RLS. Anonymous backend access is limited to drill rows with placeholder patient details and GPS rounded to about 1 km - real medical details and exact GPS are never sent in them."
- "Honest limit: localStorage is not encrypted. A real deployment needs device encryption and re-authentication, and we say that in the threat model."
- "We would not claim compliance certification - there is none - but the architectural choices (data minimisation, owner-only rows, no secrets in the bundle) are the ones a review would ask about first."

**How fast does the alert reach the desk?**
- "In the two-device runs the median was 20.2 s from crash to desk - almost all of it the 20 s cancel window. After that the alert arrives within a few seconds of the window ending (the laptop polls every 4 s), so we quote the measured median, not a precise delivery figure."

**Detection is already solved by big players - why you?**
- "Google Pixel, iPhone and several apps already detect crashes. We do not claim our detector beats them - it is a transparent rule set, not a trained model. The value is what happens *after* detection: the hospital handshake, the medical card reaching the desk before the doors open, and capacity-aware routing across hospitals. The sensor exists so the whole loop can be shown end to end."
- "If asked whether this is a detection product: no, it is a prototype of the handoff. Detection is the entry point; coordination is the pitch."

**Integration and pilot (if asked)**
- "We are not integrated with 112 or PM RAHAT. The realistic path is a coordination layer at one trauma center first - one road, one hospital, one crew, ten drills - then a district ERSS desk. That is why the first ask is a pilot partner, not a rollout."
