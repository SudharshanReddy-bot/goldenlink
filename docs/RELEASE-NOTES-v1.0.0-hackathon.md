# GoldenLink v1.0.0-hackathon

**IIT Madras Road Safety Hackathon 2027 - Theme 3: Emergency Care that Saves Crash Victims**

A crash-to-care coordination prototype. A phone detects a crash (impact plus a stop signature), opens a 20-second cancel window, then carries the victim's GPS position, medical card and injury level to the nearest trauma-ready hospital: accept / pass / auto-pass, ambulance handoff, triage and an evidence log.

## Downloads

- `GoldenLink.apk` - Android debug APK (sideload; allow installs from unknown apps)
- `GoldenLink.exe` - Windows app (unsigned; on SmartScreen choose *More info -> Run anyway*)
- `SHA256SUMS.txt` - checksums

## In this build

- Seven views: overview, live demo, hospital operations, medical ID, triage console, sensor lab, impact & evidence.
- Real phone-motion crash detector (`DeviceMotion`): impact threshold + stop signature or GPS speed drop, gravity frozen during impact, free-fall and rotation context, threshold presets.
- GPS coordinates on the crash card (Maps link), in the incident payload and in the drill CSV.
- 20-second cancel window, auto-pass to the next trauma hospital, ambulance simulation.
- Bystander report (unknown answers treated as RED), owner-only medical profile, opaque QR card ID.
- PWA offline shell, optional Supabase drill sync, Android APK and Windows EXE from one source.
- Evidence page with linked sources, field-notes template and a 10-drill protocol template.

## Important limits

**This is a simulation.** It does not connect to 112, PM RAHAT, hospitals or ambulances, and it never dispatches help. Call **112** in a real emergency. Every hospital, person and drill is **sample** data. Crash detection is heuristic and not certified; triage rules are demo decision support, not clinical validation.

## Checksums

See `SHA256SUMS.txt`.
