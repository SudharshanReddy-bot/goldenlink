# Sensor regression results

Generated 2026-12-19T12:17:25Z by `tests/sensor_test.py` (V8, real `assets/js/sensor.js`).
Scenarios are **synthetic** (stubbed DeviceMotion / GPS), not real crash recordings.

## Summary

- Scenarios: **11** synthetic (+ replay: 1)
- Missed crashes: **0** (required: 0)
- False alarms: **1** (cap: 1)
- Result: **PASS**

## Crash scenarios (must trigger)

| Scenario | Expected | Result | Runs |
| --- | --- | --- | --- |
| frontal impact + stop | trigger | PASS | 1 |
| speed drop while phone jitters | trigger | PASS | 1 |
| 2.5g hit at the 2.2g threshold | trigger | PASS | 1 |
| rear-end hit while stopped | trigger | PASS | 1 |
| secondary impact | trigger | PASS | 1 |
| stop after a bout of shaking | trigger | PASS | 1 |

## Non-crash scenarios (must not trigger)

| Scenario | Expected | Result | Runs |
| --- | --- | --- | --- |
| pothole on a moving vehicle | no trigger | PASS | 0 |
| continued shaking | no trigger | PASS | 0 |
| hard braking | no trigger | PASS | 0 |
| jerk below threshold | no trigger | PASS | 0 |
| phone drop (free fall flagged) | no trigger | FALSE ALARM | 1 |

## Replay (real recordings)

- File: `synthetic_crash.csv` | 1000 rows | 20.0s | unit m/s^2
  - Triggered: **yes** | peak 4.60g | Crash signature confirmed. Cancel window running.

## Known limits

- Synthetic scenarios, not real crashes. Do not test with real vehicles.
- Detection in the app only runs while the app is open.
- Without GPS, a dropped phone and a crash can end in the same still state; the app shows a free-fall note and a 20s cancel window.
- Threshold-based detector; see README for the research alignment.
