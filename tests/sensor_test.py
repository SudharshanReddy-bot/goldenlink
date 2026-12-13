#!/usr/bin/env python3
"""Automated regression test for the Setu crash sensor.

Runs the real assets/js/sensor.js in V8 (py-mini-racer) with stubbed
DeviceMotion / geolocation / store, checks every crash scenario and the
false-alarm cap, and writes sensor-test-results.md. The scenarios are
synthetic; they are not real crash recordings.

    py tests/sensor_test.py
    py tests/sensor_test.py --replay my_recording.csv
    py tests/sensor_test.py --replay recordings/      # every *.csv in a folder

`--replay` accepts Phyphox or Sensor Logger accelerometer CSVs (columns
time / seconds_elapsed, x, y, z in m/s^2 or g, optional speed). A folder
reports, for each file, whether the detector triggered. Thresholds are not
changed by a replay.

Requires: py -m pip install py-mini-racer
Exit code 0 only when there are no missed crashes and false alarms stay
within the stated cap.
"""
import argparse
import csv
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SENSOR_JS = ROOT / "assets" / "js" / "sensor.js"
RESULTS = ROOT / "sensor-test-results.md"

MAX_FALSE_ALARMS = 1  # stated cap: at most one false alarm across the scenarios

STUBS = r"""
var window = this;
var document = { querySelector: function () { return null; } };
window.addEventListener = function () {};
window.removeEventListener = function () {};
window.isSecureContext = true;
var __geo = null;
var navigator = {
  geolocation: {
    watchPosition: function (cb) { __geo = cb; return 1; },
    clearWatch: function () { __geo = null; }
  }
};
window.GL = {
  util: { storage: { get: function () { return null; }, set: function () {} } },
  store: {
    started: [],
    busy: false,
    isBusy: function () { return this.busy; },
    start: function (trigger, opts) { this.started.push({ trigger: trigger, opts: opts }); return true; }
  },
  modal: { open: false, isOpen: function () { return this.open; } },
  requestRender: function () {}
};
window.DeviceMotionEvent = function () {};
var G = 9.80665;
var __t0 = 0;
var __replayT0 = 0;

function begin(threshold) {
  GL.sensor.disable();
  GL.sensor.enable();
  GL.sensor._reset();
  GL.sensor.setThreshold(threshold || 2.2);
  GL.store.started = [];
  __t0 = Date.now();
}
function feed(z, dt) { GL.sensor._handleSample(0, 0, z, __t0 + (dt || 0)); }
function baseline(dt) { for (var i = 0; i < 5; i++) feed(G, (dt || 0) + i * 16); }
function impact(dt, g) { g = g == null ? 4.6 : g; for (var i = 0; i < 3; i++) feed(G * (1 + g), (dt == null ? 100 : dt) + i * 16); }
function quiet(dt, n, step) { n = n || 90; step = step || 20; for (var i = 0; i < n; i++) feed(G, (dt == null ? 200 : dt) + i * step); }
function shake(dt, n) { n = n || 300; for (var i = 0; i < n; i++) feed(i % 2 ? G * 3.6 : G * 0.4, (dt == null ? 200 : dt) + i * 16); }
function setSpeed(kmh) { if (__geo) __geo({ coords: { speed: kmh / 3.6, latitude: 12.9716, longitude: 77.5946, accuracy: 8 } }); }
function runs() { return GL.store.started.length; }

function replayStart() { begin(2.2); __replayT0 = Date.now(); }
function replayFeed(x, y, z, t) { GL.sensor._handleSample(x, y, z, __replayT0 + t); return true; }
function replaySpeed(kmh, t) { GL.sensor._setSpeed(kmh, __replayT0 + t); return true; }
function replayResult() {
  var s = GL.sensor.status();
  return JSON.stringify({ started: runs(), peak: s.peak, reason: s.reason });
}
"""

CRASH_SCENARIOS = [
    ("frontal impact + stop", "begin(); baseline(); impact(); quiet();"),
    ("speed drop while phone jitters", "begin(); setSpeed(60); baseline(); impact(); setSpeed(5); for (var i = 0; i < 20; i++) feed(G * (i % 2 ? 3.6 : 0.4), 300 + i * 16);"),
    ("2.5g hit at the 2.2g threshold", "begin(); baseline(); impact(100, 2.5); quiet(120);"),
    ("rear-end hit while stopped", "begin(); setSpeed(0); baseline(); impact(100, 6.0); quiet(120);"),
    ("secondary impact", "begin(); baseline(); impact(); impact(300, 4.0); quiet(400);"),
    ("stop after a bout of shaking", "begin(); baseline(); impact(); shake(200, 60); quiet(1200);"),
]

NO_CRASH_SCENARIOS = [
    ("pothole on a moving vehicle", "begin(); baseline(); impact(100, 2.5); for (var i = 0; i < 160; i++) feed(G * (1 + (i % 3 ? 0.6 : -0.35)), 200 + i * 16);"),
    ("continued shaking", "begin(); baseline(); impact(); shake();"),
    ("hard braking", "begin(); baseline(); for (var i = 0; i < 120; i++) feed(G * 0.5, 100 + i * 16);"),
    ("jerk below threshold", "begin(); baseline(); impact(100, 1.0); quiet();"),
    ("phone drop (free fall flagged)", "begin(); baseline(); for (var i = 0; i < 12; i++) feed(G * 0.15, 100 + i * 16); impact(300, 5.0); quiet(400);"),
]


def context():
    from py_mini_racer import MiniRacer
    ctx = MiniRacer()
    ctx.eval(STUBS)
    ctx.eval(SENSOR_JS.read_text(encoding="utf-8"))
    return ctx


def parse_time(values, header):
    name = header.lower()
    first = values[0]
    if "second" in name or "elapsed" in name:
        return [float(v) * 1000 for v in values]
    if "ms" in name:
        return [float(v) for v in values]
    if first.strip().replace(".", "").isdigit() and float(first) > 1e11:
        return [float(v) for v in values]  # epoch milliseconds
    if first.strip().replace(".", "").isdigit() and float(first) > 1e6:
        return [float(v) * 1000 for v in values]  # epoch seconds
    return [float(v) * 1000 for v in values]  # seconds


def run_replay(ctx, path: Path) -> dict:
    with path.open(newline="", encoding="utf-8-sig") as fh:
        rows = list(csv.reader(fh))
    if len(rows) < 2:
        raise SystemExit("replay CSV is empty")
    header = [h.strip() for h in rows[0]]
    low = [h.lower() for h in header]

    def column(*names):
        for name in names:
            for i, h in enumerate(low):
                if h == name or h.startswith(name + " ") or h.startswith(name + "("):
                    return i
        return None

    ti = column("seconds_elapsed", "time", "timestamp", "t")
    xi, yi, zi = column("x"), column("y"), column("z")
    si = column("speed", "velocity")
    if None in (ti, xi, yi, zi):
        raise SystemExit("replay CSV needs time, x, y and z columns; got: " + ", ".join(header))

    data = [r for r in rows[1:] if len(r) > max(ti, xi, yi, zi) and any(c.strip() for c in r)]
    times = parse_time([r[ti] for r in data], header[ti])
    xs = [float(r[xi]) for r in data]
    ys = [float(r[yi]) for r in data]
    zs = [float(r[zi]) for r in data]

    # Accelerometer CSVs are m/s^2 unless the header says g.
    zhead = low[zi]
    scale = 9.80665 if ("(g)" in zhead or zhead.endswith(" g") or zhead == "g") else 1.0
    speed_scale = 1.0
    if si is not None and "km" in low[si]:
        speed_scale = 3.6  # km/h -> the sensor expects km/h too, so no conversion needed

    ctx.eval("replayStart();")
    base = times[0]
    for i in range(len(data)):
        t = times[i] - base
        if si is not None and i < len(data) and data[i][si].strip():
            kmh = float(data[i][si]) * (1.0 if "km" in low[si] else 3.6)
            ctx.call("replaySpeed", kmh, t)
        ctx.call("replayFeed", xs[i] * scale, ys[i] * scale, zs[i] * scale, t)
    result = json.loads(ctx.eval("replayResult()"))
    result.update({"file": path.name, "rows": len(data), "duration_s": round((times[-1] - base) / 1000, 1),
                   "unit": "g" if scale != 1.0 else "m/s^2"})
    return result


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--replay", type=Path, help="CSV, or a folder of CSVs, from Phyphox or Sensor Logger")
    args = ap.parse_args()

    try:
        ctx = context()
    except ImportError:
        print("py-mini-racer is missing: py -m pip install py-mini-racer")
        return 2

    crashes, no_crashes = [], []
    for name, code in CRASH_SCENARIOS:
        ctx.eval(code)
        crashes.append({"name": name, "runs": ctx.eval("runs()")})
    for name, code in NO_CRASH_SCENARIOS:
        ctx.eval(code)
        no_crashes.append({"name": name, "runs": ctx.eval("runs()")})

    misses = [c for c in crashes if c["runs"] < 1]
    false_alarms = [c for c in no_crashes if c["runs"] > 0]
    replays = []
    if args.replay:
        if args.replay.is_dir():
            files = sorted(p for p in args.replay.iterdir() if p.suffix.lower() == ".csv")
            if not files:
                raise SystemExit("no CSV files in " + str(args.replay))
        else:
            files = [args.replay]
        for path in files:
            replays.append(run_replay(ctx, path))

    ok = not misses and len(false_alarms) <= MAX_FALSE_ALARMS

    lines = [
        "# Sensor regression results",
        "",
        f"Generated {datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')} by `tests/sensor_test.py` (V8, real `assets/js/sensor.js`).",
        "Scenarios are **synthetic** (stubbed DeviceMotion / GPS), not real crash recordings.",
        "",
        "## Summary",
        "",
        f"- Scenarios: **{len(crashes) + len(no_crashes)}** synthetic (+ replay: {len(replays) or 'not run'})",
        f"- Missed crashes: **{len(misses)}** (required: 0)",
        f"- False alarms: **{len(false_alarms)}** (cap: {MAX_FALSE_ALARMS})",
        f"- Result: **{'PASS' if ok else 'FAIL'}**",
        "",
        "## Crash scenarios (must trigger)",
        "",
        "| Scenario | Expected | Result | Runs |",
        "| --- | --- | --- | --- |",
    ]
    for c in crashes:
        lines.append(f"| {c['name']} | trigger | {'PASS' if c['runs'] else 'MISS'} | {c['runs']} |")
    lines += [
        "",
        "## Non-crash scenarios (must not trigger)",
        "",
        "| Scenario | Expected | Result | Runs |",
        "| --- | --- | --- | --- |",
    ]
    for c in no_crashes:
        lines.append(f"| {c['name']} | no trigger | {'FALSE ALARM' if c['runs'] else 'PASS'} | {c['runs']} |")
    lines += ["", "## Replay (real recordings)", ""]
    if replays:
        for r in replays:
            lines.append(f"- File: `{r['file']}` | {r['rows']} rows | {r['duration_s']}s | unit {r['unit']}")
            lines.append(f"  - Triggered: **{'yes' if r['started'] else 'no'}** | peak {r['peak']:.2f}g | {r['reason'] or 'no note'}")
    else:
        lines.append("Not run. Use `py tests/sensor_test.py --replay recording.csv` (or a folder) with a Phyphox or Sensor Logger export.")
    lines += ["", "## Known limits", "",
              "- Synthetic scenarios, not real crashes. Do not test with real vehicles.",
              "- Detection in the app only runs while the app is open.",
              "- Without GPS, a dropped phone and a crash can end in the same still state; the app shows a free-fall note and a 20s cancel window.",
              "- Threshold-based detector; see README for the research alignment."]
    RESULTS.write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"crashes {len(crashes) - len(misses)}/{len(crashes)} (synthetic), false alarms {len(false_alarms)}/{len(no_crashes)} (cap {MAX_FALSE_ALARMS})")
    for c in misses:
        print("  MISS " + c["name"])
    for c in false_alarms:
        print("  FALSE ALARM " + c["name"])
    for r in replays:
        print(f"  replay {r['file']}: {'triggered' if r['started'] else 'no trigger'}, peak {r['peak']:.2f}g")
    print("wrote " + RESULTS.name)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
