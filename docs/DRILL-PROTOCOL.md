# 10-drill protocol: manual call vs Setu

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

Fill only with real drill results. Empty cells are intentional.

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
