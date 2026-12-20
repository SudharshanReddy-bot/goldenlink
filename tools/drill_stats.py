#!/usr/bin/env python3
"""Summarise the 10-drill manual-vs-Setu results.

    py tools/drill_stats.py docs/drill-results-template.csv

Reads the filled CSV (columns: drill_id, method, t1_minus_t0_s,
t2_minus_t1_s, info_complete, notes; method is "manual" or "setu") and
prints the medians plus ready-to-paste lines for the README, the deck and
docs/DRILL-PROTOCOL.md.

Only real drill data belongs in the CSV. With no data the script says so
and prints nothing else - it never fills in placeholder numbers.
"""
import csv
import statistics
import sys
from pathlib import Path

LOW_N = 5  # per arm; below this the numbers are a demonstration, not a result


def median(values):
    return statistics.median(values) if values else None


def fmt(seconds):
    if seconds is None:
        return "-"
    return f"{seconds:.0f} s" if seconds >= 10 else f"{seconds:.1f} s"


def main():
    path = Path(sys.argv[1] if len(sys.argv) > 1 else "docs/drill-results-template.csv")
    if not path.exists():
        raise SystemExit(f"no such file: {path}")
    rows = []
    with path.open(newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            row = {k.strip(): (v or "").strip() for k, v in row.items() if k}
            if not row.get("t1_minus_t0_s") and not row.get("t2_minus_t1_s"):
                continue
            try:
                rows.append({
                    "id": row.get("drill_id", "?"),
                    "method": "manual" if row.get("method", "").lower().startswith("man") else "setu",
                    "notify": float(row["t1_minus_t0_s"]) if row.get("t1_minus_t0_s") else None,
                    "accept": float(row["t2_minus_t1_s"]) if row.get("t2_minus_t1_s") else None,
                    "complete": row.get("info_complete", ""),
                })
            except ValueError:
                raise SystemExit(f"drill {row.get('drill_id')}: times must be numbers (seconds)")

    if not rows:
        print(f"{path}: no drill results yet - run the drills first (docs/DRILL-PROTOCOL.md).")
        return 0

    out = {}
    for arm in ("manual", "setu"):
        arm_rows = [r for r in rows if r["method"] == arm]
        notify = [r["notify"] for r in arm_rows if r["notify"] is not None]
        accept = [r["accept"] for r in arm_rows if r["accept"] is not None]
        complete = [r["complete"].lower() in ("yes", "y", "true", "1") for r in arm_rows if r["complete"]]
        out[arm] = {
            "n": len(arm_rows),
            "notify": median(notify),
            "accept": median(accept),
            "complete": (sum(complete), len(complete)),
        }

    print(f"{path}: {len(rows)} drills")
    for arm, label in (("manual", "Manual call"), ("setu", "Setu")):
        o = out[arm]
        print(f"  {label:<12} n={o['n']}  median T1-T0 {fmt(o['notify'])}  median T2-T1 {fmt(o['accept'])}"
              + (f"  info complete {o['complete'][0]}/{o['complete'][1]}" if o['complete'][1] else ""))
    if min(o["n"] for o in out.values()) < LOW_N:
        print(f"\n  Small sample (< {LOW_N} per arm): report as table-top drills, not a statistical result.")

    mn, sn = out["manual"]["notify"], out["setu"]["notify"]
    ma, sa = out["manual"]["accept"], out["setu"]["accept"]
    print("\nREADME (Results, after the drill protocol line):")
    print(f"  - {len(rows)} table-top drills (manual call vs Setu): median crash->hospital "
          f"**{fmt(mn)} manual vs {fmt(sn)} Setu**, median hospital->accept **{fmt(ma)} vs {fmt(sa)}**; "
          f"n={out['manual']['n']} manual / {out['setu']['n']} Setu, a demonstration, not a statistical result.")
    print("\nDeck (results slide):")
    print(f"  \"{fmt(mn)} vs {fmt(sn)} - desk informed faster with Setu in {len(rows)} table-top drills\"")
    print("\nDRILL-PROTOCOL.md (Summary line):")
    print(f"  median T1-T0 manual = {fmt(mn)}, Setu = {fmt(sn)}; median T2-T1 manual = {fmt(ma)}, Setu = {fmt(sa)}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
