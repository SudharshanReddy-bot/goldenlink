#!/usr/bin/env python3
"""Convert CC0 Kenney vehicle GLBs into Setu's Canvas-2D mesh format.

    py tools/glb_to_mesh.py

Reads assets/models/{ambulance,sedan,suv}.glb + colormap.png and writes
assets/js/models-data.js (window.SETU_MODELS). Pure standard library: GLB
container, accessors, node transforms and an RGBA PNG decoder are all here.

The models are rotated so their length runs along X (matching the existing
procedural vehicles), scaled to a sensible world length, grounded at y=0 and
centred on X/Z. Tiny triangles are dropped to keep the canvas renderer fast.
"""
import json
import math
import pathlib
import struct
import zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "assets" / "models"
OUT = ROOT / "assets" / "js" / "models-data.js"

MODELS = {
    "ambulance": {"file": "ambulance.glb", "length": 4.8, "min_area": 0.015},
    "sedan": {"file": "sedan.glb", "length": 4.4, "min_area": 0.015},
    "suv": {"file": "suv.glb", "length": 4.6, "min_area": 0.02},
}

COMPONENT = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
TYPE_COUNT = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}


# ---------------------------------------------------------------- GLB
def load_glb(path):
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67:
        raise SystemExit(f"{path.name} is not a GLB")
    offset = 12
    js, binary = None, b""
    while offset < length:
        clen, ctype = struct.unpack_from("<II", data, offset)
        chunk = data[offset + 8:offset + 8 + clen]
        if ctype == 0x4E4F534A:
            js = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            binary = chunk
        offset += 8 + clen
    return js, binary


def read_accessor(js, binary, index):
    acc = js["accessors"][index]
    view = js["bufferViews"][acc["bufferView"]]
    fmt, size = COMPONENT[acc["componentType"]]
    count = TYPE_COUNT[acc["type"]]
    stride = view.get("byteStride") or size * count
    base = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    out = []
    for i in range(acc["count"]):
        values = struct.unpack_from("<" + fmt * count, binary, base + i * stride)
        out.append(values if count > 1 else values[0])
    return out


# ---------------------------------------------------------------- matrices
def mat_identity():
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]


def mat_mul(a, b):
    out = [0] * 16
    for row in range(4):
        for col in range(4):
            out[row * 4 + col] = sum(a[row * 4 + k] * b[k * 4 + col] for k in range(4))
    return out


def mat_transform(m, p):
    x, y, z = p
    return [
        m[0] * x + m[1] * y + m[2] * z + m[3],
        m[4] * x + m[5] * y + m[6] * z + m[7],
        m[8] * x + m[9] * y + m[10] * z + m[11],
    ]


def node_matrix(node):
    if "matrix" in node:
        m = node["matrix"]
        return [m[c * 4 + r] for r in range(4) for c in range(4)]
    tx, ty, tz = node.get("translation", [0, 0, 0])
    qx, qy, qz, qw = node.get("rotation", [0, 0, 0, 1])
    sx, sy, sz = node.get("scale", [1, 1, 1])
    rot = [
        1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw),
        2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw),
        2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy),
    ]
    return [
        rot[0] * sx, rot[1] * sy, rot[2] * sz, tx,
        rot[3] * sx, rot[4] * sy, rot[5] * sz, ty,
        rot[6] * sx, rot[7] * sy, rot[8] * sz, tz,
        0, 0, 0, 1,
    ]


# ---------------------------------------------------------------- PNG
def load_png(path):
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise SystemExit("colormap is not a PNG")
    pos, idat, palette, trns = 8, b"", None, None
    width = height = bit = ctype = 0
    while pos < len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        kind = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + length]
        if kind == b"IHDR":
            width, height, bit, ctype = struct.unpack(">IIBB", chunk[:10])
        elif kind == b"PLTE":
            palette = chunk
        elif kind == b"tRNS":
            trns = chunk
        elif kind == b"IDAT":
            idat += chunk
        elif kind == b"IEND":
            break
        pos += 12 + length
    if bit != 8:
        raise SystemExit(f"unsupported PNG bit depth {bit}")
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}[ctype]
    bpp = max(1, channels)
    stride = width * channels
    raw = zlib.decompress(idat)
    rows, prev, off = [], bytearray(stride), 0
    for _ in range(height):
        f = raw[off]
        off += 1
        row = bytearray(raw[off:off + stride])
        off += stride
        if f == 1:
            for i in range(bpp, stride):
                row[i] = (row[i] + row[i - bpp]) & 255
        elif f == 2:
            for i in range(stride):
                row[i] = (row[i] + prev[i]) & 255
        elif f == 3:
            for i in range(stride):
                left = row[i - bpp] if i >= bpp else 0
                row[i] = (row[i] + ((left + prev[i]) >> 1)) & 255
        elif f == 4:
            for i in range(stride):
                a = row[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pred = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                row[i] = (row[i] + pred) & 255
        rows.append(row)
        prev = row
    pixels = []
    for row in rows:
        for x in range(width):
            if ctype == 6:
                r, g, b, a = row[x * 4:x * 4 + 4]
            elif ctype == 2:
                r, g, b = row[x * 3:x * 3 + 3]
                a = 255
            elif ctype == 0:
                r = g = b = row[x]
                a = 255
            elif ctype == 3:
                idx = row[x]
                r, g, b = palette[idx * 3:idx * 3 + 3]
                a = trns[idx] if trns and idx < len(trns) else 255
            else:
                r = g = b = 0
                a = 255
            pixels.append((r, g, b, a))
    return width, height, pixels


# ---------------------------------------------------------------- convert
def collect_instances(js):
    instances = []
    parents = {}

    def walk(index, parent):
        node = js["nodes"][index]
        m = mat_mul(parent, node_matrix(node))
        if "mesh" in node:
            instances.append((node["mesh"], m))
        for child in node.get("children", []):
            walk(child, m)

    for root in js.get("scenes", [{}])[js.get("scene", 0)].get("nodes", []):
        walk(root, mat_identity())
    return instances


def convert(name, spec, colormap):
    js, binary = load_glb(MODELS_DIR / spec["file"])
    tw, th, pixels = colormap

    def sample(u, v):
        x = int((u % 1.0) * tw) % tw
        y = int((v % 1.0) * th) % th
        return pixels[y * tw + x]

    tris = []
    for mesh_index, matrix in collect_instances(js):
        for prim in js["meshes"][mesh_index]["primitives"]:
            if prim.get("mode", 4) != 4:
                continue
            attrs = prim["attributes"]
            if "TEXCOORD_0" not in attrs:
                continue
            positions = [mat_transform(matrix, p) for p in read_accessor(js, binary, attrs["POSITION"])]
            uvs = read_accessor(js, binary, attrs["TEXCOORD_0"])
            indices = read_accessor(js, binary, prim["indices"]) if "indices" in prim else list(range(len(positions)))
            for i in range(0, len(indices) - 2, 3):
                a, b, c = indices[i], indices[i + 1], indices[i + 2]
                u = (uvs[a][0] + uvs[b][0] + uvs[c][0]) / 3
                v = (uvs[a][1] + uvs[b][1] + uvs[c][1]) / 3
                r, g, bl, alpha = sample(u, v)
                if alpha < 128:
                    continue
                tris.append((positions[a], positions[b], positions[c], (r, g, bl)))
    if not tris:
        raise SystemExit(f"{name}: no textured triangles found")

    # Rotate +Z forward to +X forward (matching the procedural vehicles).
    rotated = []
    for a, b, c, col in tris:
        rot = lambda p: (p[2], p[1], -p[0])
        rotated.append((rot(a), rot(b), rot(c), col))

    all_points = [p for tri in rotated for p in tri[:3]]
    minx = min(p[0] for p in all_points)
    maxx = max(p[0] for p in all_points)
    miny = min(p[1] for p in all_points)
    minz = min(p[2] for p in all_points)
    maxz = max(p[2] for p in all_points)
    scale = spec["length"] / max(maxx - minx, 1e-6)

    kept = []
    for a, b, c, col in rotated:
        pa = ((a[0] - minx) * scale, (a[1] - miny) * scale, (a[2] - (minz + maxz) / 2) * scale)
        pb = ((b[0] - minx) * scale, (b[1] - miny) * scale, (b[2] - (minz + maxz) / 2) * scale)
        pc = ((c[0] - minx) * scale, (c[1] - miny) * scale, (c[2] - (minz + maxz) / 2) * scale)
        ux, uy, uz = pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]
        vx, vy, vz = pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]
        cx, cy, cz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        area = 0.5 * math.sqrt(cx * cx + cy * cy + cz * cz)
        if area >= spec["min_area"]:
            kept.append((pa, pb, pc, col))

    verts, lookup, faces = [], {}, []
    for a, b, c, col in kept:
        idx = []
        for p in (a, b, c):
            key = (round(p[0], 3), round(p[1], 3), round(p[2], 3))
            if key not in lookup:
                lookup[key] = len(verts)
                verts.append(key)
            idx.append(lookup[key])
        faces.append([idx[0], idx[1], idx[2], col[0], col[1], col[2]])
    return {
        "verts": verts,
        "faces": faces,
        "stats": {"triangles_in": len(tris), "triangles_kept": len(kept), "vertices": len(verts)},
    }


def main():
    colormap = load_png(MODELS_DIR / "colormap.png")
    output = {}
    for name, spec in MODELS.items():
        if not (MODELS_DIR / spec["file"]).exists():
            print(f"skip {name}: missing {spec['file']}")
            continue
        result = convert(name, spec, colormap)
        output[name] = {"v": [c for p in result["verts"] for c in p], "f": result["faces"]}
        s = result["stats"]
        print(f"{name}: {s['triangles_kept']}/{s['triangles_in']} triangles kept, {s['vertices']} vertices")
    body = json.dumps(output, separators=(",", ":"))
    OUT.write_text(
        "/* Generated by tools/glb_to_mesh.py from Kenney CC0 vehicle models.\n"
        "   Do not edit by hand. */\n"
        "window.SETU_MODELS = " + body + ";\n",
        encoding="utf-8"
    )
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()

