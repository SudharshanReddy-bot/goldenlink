#!/usr/bin/env python3
"""Generate GoldenLink PWA icons (192, 512, maskable 512) as PNGs.

Pure-stdlib rasterizer: draws the same mark as the in-app brand SVG
(gold gradient rounded square, dark ECG pulse, plus sign, red dot ring)
with distance-field anti-aliasing at 2x and box-downsamples. No PIL needed.

    py tools/make_icons.py
"""
import math
import struct
import sys
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"

BG = (6, 11, 17)          # #060b11
DARK = (21, 16, 5)        # #151005 stroke
GRAD_TOP = (255, 223, 144)   # #ffdf90
GRAD_BOT = (232, 169, 28)    # #e8a91c


def hex_rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


# Mark geometry in the 40x40 brand viewBox (matches GL.ui.brandMark).
ECG = [(11, 25), (15.5, 18), (18, 25.5), (21, 22), (24, 28.5), (27, 25.5), (30, 22)]
PLUS_V = ((27, 9.5), (27, 14.5))
PLUS_H = ((24.5, 12), (29.5, 12))
RING_C = (10.5, 14)
RING_R = 3


def seg_dist2(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    l2 = dx * dx + dy * dy
    if l2 == 0:
        return (px - ax) ** 2 + (py - ay) ** 2
    t = ((px - ax) * dx + (py - ay) * dy) / l2
    t = 0.0 if t < 0.0 else (1.0 if t > 1.0 else t)
    ex, ey = ax + t * dx - px, ay + t * dy - py
    return ex * ex + ey * ey


def render(size, maskable=False):
    """Render at `size` with 2x supersampling; returns RGB rows (list of bytearray)."""
    ss = 2
    big = size * ss
    # Mark transform: fit 40-unit box into canvas.
    if maskable:
        scale = (big * 0.72) / 40.0
        inset = 0.0
        radius = 0.0
    else:
        scale = (big * 0.88) / 40.0
        inset = big * 0.06
        radius = big * 0.11
    ox = (big - 40 * scale) / 2.0
    oy = (big - 40 * scale) / 2.0

    def P(x, y):
        return (ox + x * scale, oy + y * scale)

    segs = []
    pts = [P(x, y) for x, y in ECG]
    segs += [(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    segs.append((P(*PLUS_V[0]), P(*PLUS_V[1])))
    segs.append((P(*PLUS_H[0]), P(*PLUS_H[1])))
    stroke_w = 2.4 * scale
    ring_cx, ring_cy = P(*RING_C)
    ring_r = RING_R * scale
    ring_w = 2.0 * scale

    rows = []
    rect_lo = inset
    rect_hi = big - inset
    for y in range(big):
        py = y + 0.5
        row = bytearray()
        # Rounded-rect SDF pieces for this row (outside x-range -> bg).
        for x in range(big):
            px = x + 0.5
            # Inside rounded-rect bounds + corner circles?
            inside = rect_lo <= px <= rect_hi and rect_lo <= py <= rect_hi
            if inside and radius > 0:
                in_corner_x = px < rect_lo + radius or px > rect_hi - radius
                in_corner_y = py < rect_lo + radius or py > rect_hi - radius
                if in_corner_x and in_corner_y:
                    ccx = rect_lo + radius if px < rect_lo + radius else rect_hi - radius
                    ccy = rect_lo + radius if py < rect_lo + radius else rect_hi - radius
                    if (px - ccx) ** 2 + (py - ccy) ** 2 > radius * radius:
                        inside = False
            if not inside:
                row += bytes(BG)
                continue
            # Vertical gradient across the rect.
            t = (py - rect_lo) / max(1.0, (rect_hi - rect_lo))
            r = int(GRAD_TOP[0] + (GRAD_BOT[0] - GRAD_TOP[0]) * t)
            g = int(GRAD_TOP[1] + (GRAD_BOT[1] - GRAD_TOP[1]) * t)
            b = int(GRAD_TOP[2] + (GRAD_BOT[2] - GRAD_TOP[2]) * t)
            # Dark strokes: min distance to segments.
            best = 1e18
            for (ax, ay), (bx, by) in segs:
                d2 = seg_dist2(px, py, ax, ay, bx, by)
                if d2 < best:
                    best = d2
            d = math.sqrt(best)
            cover = 0.5 - (d - stroke_w / 2.0)
            cover = 0.0 if cover < 0.0 else (1.0 if cover > 1.0 else cover)
            # Ring stroke.
            rd = abs(math.hypot(px - ring_cx, py - ring_cy) - ring_r)
            rcover = 0.5 - (rd - ring_w / 2.0)
            rcover = 0.0 if rcover < 0.0 else (1.0 if rcover > 1.0 else rcover)
            cover = max(cover, rcover)
            if cover > 0:
                r = int(r + (DARK[0] - r) * cover)
                g = int(g + (DARK[1] - g) * cover)
                b = int(b + (DARK[2] - b) * cover)
            row += bytes((r, g, b))
        rows.append(row)

    if ss == 1:
        return rows
    # Box-downsample ss x ss -> size.
    out_rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            sr = sg = sb = 0
            for dy in range(ss):
                src = rows[y * ss + dy]
                for dx in range(ss):
                    o = (x * ss + dx) * 3
                    sr += src[o]; sg += src[o + 1]; sb += src[o + 2]
            n = ss * ss
            row += bytes((sr // n, sg // n, sb // n))
        out_rows.append(row)
    return out_rows


def write_png(path, size, rows):
    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + bytes(r) for r in rows)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    png = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)
           + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
    path.write_bytes(png)
    print(f"wrote {path.relative_to(ROOT)} ({path.stat().st_size} bytes)")


def main():
    OUT.mkdir(exist_ok=True)
    write_png(OUT / "icon-512.png", 512, render(512, maskable=False))
    write_png(OUT / "maskable-512.png", 512, render(512, maskable=True))
    write_png(OUT / "icon-192.png", 192, render(192, maskable=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
