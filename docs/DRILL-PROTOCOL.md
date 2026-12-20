# 10-drill protocol: manual call vs Setu

## Simple version (read this first)

1. Two people, two devices: phone with Setu, laptop on Hospital ops.
2. Pick one scenario card. Start a stopwatch. Read the card out loud.
3. **Call test:** the other person listens and writes the facts. Lap T1 when they have all the facts, T2 when they say "accepted".
4. **App test:** same card, press Crash then Send now on the phone. Lap T1 when the alert shows on the laptop, T2 when they press Accept.
5. Repeat 10 times (5 call, 5 app, alternating). Write every time in `docs/drill-results-template.csv`.
6. Send the CSV for the medians. Never dial 112 for a drill.

The rest of this page is the detail behind those six steps.

Purpose: compare the *coordination* step - how fast and how completely a
hospital desk is informed - between a manual emergency call and Setu, using
the same scenario card. This measures the handshake, not clinical care.

> **Safety first.** Table-top or parked-car drills only. Never stage a real
> crash. **Do not dial 112 for a drill** - it is for real emergencies. The
> "manual" arm uses a confederate playing an emergency call-taker (or a mock
> dispatcher number agreed with your institution).

## Roles

- **Caller / rider** - reads the scenario card, speaks the report.
- **Dispatcher** - plays the call-taker in the manual arm (answers, asks).
- **Hospital desk** - receives the alert; accepts or passes.
- **Observer** - keeps the clock and fills the sheet. Does not prompt.

## Setup

1. One scenario card per drill (same card for both arms): road, number of
   injured, one critical patient with a known blood group and allergy.
2. Same hospital desk for all ten drills, same room, same network.
3. Ten drills, alternating methods (5 manual, 5 Setu), order randomised.
4. Record every drill, including failures.

## What is measured

| Code | Moment | How it is timed |
| --- | --- | --- |
| T0 | Crash trigger (card read out loud) | Observer starts the clock |
| T1 | Hospital received (desk has the patient facts) | Manual: call-taker says "hospital notified". Setu: the alert appears on the desk |
| T2 | Hospital accepted | Desk says "accepted" / presses Accept |
| C | Information complete | Blood group, allergy, injured count and location all received: yes / no |

Setu records T0, T1 and T2 itself: `triggered_at`, `hospital_received_at`,
`accepted_at` in the drill CSV (**Impact & evidence → CSV**). For the manual
arm, the observer writes the clock times.

Durations: T1−T0 (notification), T2−T1 (acceptance), T2−T0 (total).

## Results

Fill only with real drill results. Empty cells are intentional. Fill
`docs/drill-results-template.csv` and run `py tools/drill_stats.py` for the
medians here, in the README and in the deck.

| # | Method | Condition | T0 triggered | T1 hospital received | T2 accepted | Info complete | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | manual | | | | | | |
| 2 | Setu | | | | | | |
| 3 | manual | | | | | | |
| 4 | Setu | | | | | | |
| 5 | manual | | | | | | |
| 6 | Setu | | | | | | |
| 7 | manual | | | | | | |
| 8 | Setu | | | | | | |
| 9 | manual | | | | | | |
| 10 | Setu | | | | | | |

Summary (fill after the ten drills): median T1−T0 manual = [TODO: me],
Setu = [TODO: me]; median T2−T1 manual = [TODO: me], Setu = [TODO: me].

## Scenario cards

Print one card per drill and read the **same card in both arms**. Vary the facts
so the desk cannot memorise one case. Sample patients only.

**Card A - single rider, known history**

- Road: NH-48, 4-lane divided, night
- Injured: 1 (conscious, bleeding from the arm)
- Critical patient: Ravi, 22 - blood group B+, allergy: penicillin

**Card B - two injured, one unconscious**

- Road: city arterial road, rain
- Injured: 2 (one unconscious)
- Critical patient: unknown - blood group O-, no known allergy

**Card C - pedestrian**

- Road: highway service lane, dusk
- Injured: 1 (critical, breathing trouble)
- Critical patient: Meena, 45 - blood group AB+, asthma

**Card D - three injured, one trapped**

- Road: state highway, day
- Injured: 3 (one trapped in a car)
- Critical patient: Arjun, 30 - blood group A-, diabetes medication

**Card E - unknown victim**

- Road: district road, night
- Injured: 2 (one unconscious, no ID)
- Critical patient: unknown - blood group unknown, no known allergy

## Two-person variant (phone + laptop)

Two people are enough: **A holds the phone** (caller / rider / crash trigger),
**B sits at the laptop** (call-taker in the manual arm, hospital desk in both
arms, and the clock). Connect the devices as described in
[`TWO-DEVICE.md`](TWO-DEVICE.md) first - both must show the Supabase pill, and
the laptop stays on Hospital ops.

Per drill:

1. B starts a stopwatch (phone timer or a web timer) and says "go".
2. A reads the scenario card out loud, once, without adding facts.
3. **Manual arm:** A reports to B as if calling. B asks questions, writes the
   facts on paper, then acts as the desk. Lap T1 when B has the patient facts
   (and says "hospital notified"), lap T2 when B says "accepted". Note whether
   blood group, allergy, injured count and location all arrived (C).
4. **Setu arm:** A presses Crash sensor, then Send now. T1 is when the alert
   appears on the laptop desk, T2 when B presses Accept. The app records both
   itself - read them from the drill CSV afterwards as the cross-check.
5. Write the row into `docs/drill-results-template.csv`, reset the app
   (`New run`) and swap the card.

Tips that keep it fair:

- Same room, same network, same laptop for every drill.
- Use the stopwatch for both arms (the app timestamps only exist for Setu).
- If a drill fails (no alert arrives, wrong hospital), record it as a failure
  with a note - do not re-run it silently.
- Expect the phone -> laptop alert to take up to ~4 s (the laptop polls every
  4 s), so Setu's T1 includes that wait. Say so when you report the numbers.

## How to run one drill

1. Observer reads the card to the caller; caller may not add facts.
2. **Manual arm**: caller dials the confederate, reports, answers questions.
   Dispatcher writes the facts on paper and walks them to the desk.
3. **Setu arm**: caller presses Crash sensor on the phone, then Send now;
   desk accepts in the app.
4. Observer stops the clock at T1 and T2 and records C.
5. Reset the app (`New run`) before the next drill.

## Honest limits

- This measures a simulated handshake with people in a room, not ambulance
  response or outcomes.
- Two arms with five drills each cannot prove a difference; it is a
  demonstration of the method, not a statistical result.
- Setu is a prototype and is not connected to 112 or any hospital.
