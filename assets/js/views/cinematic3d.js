/* Setu - cinematic 3D tactical diorama (v0.1.1)
   -------------------------------------------------------------------------
   Zero dependencies. Canvas 2D with a hand-rolled 3D pipeline:
   perspective projection, painter's-algorithm depth sorting and flat
   lighting. The HUD is built with DOM APIs (no innerHTML, no style=""
   attributes), so it works under a strict CSP.

   Registered as GL.views.cinematic3d and reachable at #cinematic3d.
   Simulation only: sample data, no connection to 112 or real services.
   ------------------------------------------------------------------------- */
(function (GL) {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---- vector math ------------------------------------------------- */
  const v3 = (x, y, z) => ({ x, y, z });
  const vadd = (a, b) => v3(a.x + b.x, a.y + b.y, a.z + b.z);
  const vsub = (a, b) => v3(a.x - b.x, a.y - b.y, a.z - b.z);
  const vmul = (a, s) => v3(a.x * s, a.y * s, a.z * s);
  const vdot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const vcross = (a, b) => v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const vlen = (a) => Math.hypot(a.x, a.y, a.z);
  const vnorm = (a) => { const l = vlen(a) || 1; return v3(a.x / l, a.y / l, a.z / l); };
  const vlerp = (a, b, t) => v3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
  const rotY = (p, a) => v3(p.x * Math.cos(a) + p.z * Math.sin(a), p.y, -p.x * Math.sin(a) + p.z * Math.cos(a));
  const rotX = (p, a) => v3(p.x, p.y * Math.cos(a) - p.z * Math.sin(a), p.y * Math.sin(a) + p.z * Math.cos(a));

  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const shade = (c, k) => `rgb(${clamp(Math.round(c[0] * k), 0, 255)},${clamp(Math.round(c[1] * k), 0, 255)},${clamp(Math.round(c[2] * k), 0, 255)})`;
  const FOG = [7, 16, 25];
  /* Diffuse + specular + rim, then aerial-perspective fog toward the horizon. */
  const shadeSpec = (c, k, spec, rim, fog) => {
    const mix = (v, f) => Math.round(clamp(v + (f - v) * fog, 0, 255));
    const r = c[0] * k + 150 * spec + 12 * rim;
    const g = c[1] * k + 150 * spec + 20 * rim;
    const b = c[2] * k + 150 * spec + 30 * rim;
    return `rgb(${mix(r, FOG[0])},${mix(g, FOG[1])},${mix(b, FOG[2])})`;
  };

  /* ---- safe DOM builder (no innerHTML) ------------------------------ */
  const h = (tag, props, children) => {
    const el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach((key) => {
        const val = props[key];
        if (val == null || val === false) return;
        if (key === 'class') el.className = val;
        else if (key === 'text') el.textContent = val;
        else if (key === 'dataset') Object.keys(val).forEach((k) => { el.dataset[k] = val[k]; });
        else if (key === 'attrs') Object.keys(val).forEach((k) => el.setAttribute(k, val[k]));
        else if (key === 'on') Object.keys(val).forEach((k) => el.addEventListener(k, val[k]));
        else if (val === true) el.setAttribute(key, '');
        else el.setAttribute(key, val);
      });
    }
    (children || []).forEach((child) => {
      if (child == null || child === false) return;
      el.append(child.nodeType ? child : document.createTextNode(String(child)));
    });
    return el;
  };

  /* ---- mesh helpers ------------------------------------------------ */
  const mesh = () => ({ verts: [], faces: [] });

  const box = (m, cx, cy, cz, w, hh, d, color, opts) => {
    const o = opts || {};
    const base = m.verts.length;
    const hw = w / 2, hd = d / 2;
    [[-hw, 0, -hd], [hw, 0, -hd], [hw, hh, -hd], [-hw, hh, -hd],
     [-hw, 0, hd], [hw, 0, hd], [hw, hh, hd], [-hw, hh, hd]].forEach((p) => {
      m.verts.push(v3(cx + p[0], cy + p[1], cz + p[2]));
    });
    const faces = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [4, 5, 1, 0], [3, 2, 6, 7]];
    faces.forEach((idx) => m.faces.push({ idx: idx.map((i) => base + i), color, emissive: o.emissive || false }));
  };

  const pyramid = (m, cx, cy, cz, size, height, color) => {
    const base = m.verts.length;
    const s = size / 2;
    m.verts.push(v3(cx - s, cy, cz - s), v3(cx + s, cy, cz - s), v3(cx + s, cy, cz + s), v3(cx - s, cy, cz + s), v3(cx, cy + height, cz));
    [[0, 1, 2, 3], [0, 4, 1], [1, 4, 2], [2, 4, 3], [3, 4, 0]].forEach((idx) => {
      m.faces.push({ idx: idx.map((i) => base + i), color, emissive: false });
    });
  };

  const quad = (m, a, b, c, d, color, opts) => {
    const base = m.verts.length;
    m.verts.push(a, b, c, d);
    m.faces.push({ idx: [base, base + 1, base + 2, base + 3], color, emissive: (opts || {}).emissive || false });
  };

  /* ---- scene content ----------------------------------------------- */
  const PALETTE = {
    road: [18, 30, 43],
    car: [214, 162, 42],
    carAlt: [120, 150, 180],
    ambulance: [232, 236, 242],
    hospital: [116, 146, 170],
    hospitalWing: [86, 112, 134]
  };

  const makeCar = (color, scale) => {
    const m = mesh();
    const s = scale || 1;
    const glass = [22, 38, 52];
    const dark = [16, 22, 28];
    box(m, 0, 0.34 * s, 0, 4.2 * s, 0.62 * s, 1.9 * s, color);          // lower body
    box(m, 0.15 * s, 0.96 * s, 0, 3.5 * s, 0.34 * s, 1.78 * s, color);    // shoulder line
    box(m, -0.35 * s, 1.3 * s, 0, 2.0 * s, 0.5 * s, 1.55 * s, glass);     // cabin glass
    box(m, -0.45 * s, 1.78 * s, 0, 1.6 * s, 0.1 * s, 1.5 * s, color);     // roof
    box(m, 1.75 * s, 0.66 * s, 0, 0.5 * s, 0.22 * s, 1.7 * s, dark);      // front bumper
    box(m, -1.75 * s, 0.66 * s, 0, 0.5 * s, 0.22 * s, 1.7 * s, dark);     // rear bumper
    box(m, 2.1 * s, 0.78 * s, -0.58 * s, 0.14 * s, 0.16 * s, 0.42 * s, [255, 244, 200], { emissive: true });
    box(m, 2.1 * s, 0.78 * s, 0.58 * s, 0.14 * s, 0.16 * s, 0.42 * s, [255, 244, 200], { emissive: true });
    box(m, -2.1 * s, 0.8 * s, -0.58 * s, 0.14 * s, 0.16 * s, 0.42 * s, [255, 40, 60], { emissive: true });
    box(m, -2.1 * s, 0.8 * s, 0.58 * s, 0.14 * s, 0.16 * s, 0.42 * s, [255, 40, 60], { emissive: true });
    box(m, -0.35 * s, 1.52 * s, -0.78 * s, 1.7 * s, 0.3 * s, 0.02 * s, glass);   // side glass
    box(m, -0.35 * s, 1.52 * s, 0.78 * s, 1.7 * s, 0.3 * s, 0.02 * s, glass);
    box(m, 0.85 * s, 1.22 * s, -0.96 * s, 0.2 * s, 0.12 * s, 0.2 * s, dark);      // mirrors
    box(m, 0.85 * s, 1.22 * s, 0.96 * s, 0.2 * s, 0.12 * s, 0.2 * s, dark);
    box(m, -2.16 * s, 1.0 * s, 0, 0.1 * s, 0.1 * s, 1.3 * s, color);              // spoiler
    box(m, 2.16 * s, 0.5 * s, 0, 0.05 * s, 0.18 * s, 0.9 * s, [200, 210, 220]);   // plate
    [[-1.35, -0.82], [1.35, -0.82], [-1.35, 0.82], [1.35, 0.82]].forEach((p) => {
      box(m, p[0] * s, 0, p[1] * s, 0.62 * s, 0.4 * s, 0.24 * s, dark);
      box(m, p[0] * s, 0.1 * s, p[1] * s, 0.3 * s, 0.2 * s, 0.26 * s, [120, 130, 140]);
    });
    return m;
  };

  /* Layered low-poly tree: trunk plus staggered canopy. */
  const makeTree = (variant) => {
    const m = mesh();
    box(m, 0, 0, 0, 0.28, 1.5, 0.28, [74, 53, 36]);
    if (variant % 2 === 0) {
      pyramid(m, 0, 1.5, 0, 2.0, 1.6, [28, 82, 56]);
      pyramid(m, 0, 2.5, 0, 1.5, 1.3, [37, 106, 71]);
      pyramid(m, 0, 3.4, 0, 1.0, 1.0, [52, 128, 87]);
    } else {
      box(m, 0, 1.5, 0, 1.8, 0.9, 1.8, [30, 86, 59]);
      box(m, 0.1, 2.2, -0.1, 1.3, 0.8, 1.3, [40, 106, 72]);
      box(m, -0.2, 2.8, 0.2, 0.9, 0.7, 0.9, [54, 130, 90]);
    }
    return m;
  };

  /* Street lamp: pole, arm and warm head. */
  const makeLamp = () => {
    const m = mesh();
    box(m, 0, 0, 0, 0.16, 5.2, 0.16, [70, 82, 94]);
    box(m, 0.7, 5.1, 0, 1.5, 0.12, 0.12, [70, 82, 94]);
    box(m, 1.45, 4.95, 0, 0.5, 0.14, 0.28, [255, 242, 196], { emissive: true });
    return m;
  };

  const makeHospital = () => {
    const m = mesh();
    box(m, 0, 0, 0, 9, 13, 9, PALETTE.hospital);
    box(m, 6, 0, 2, 5, 7, 6, PALETTE.hospitalWing);
    box(m, 0, 13, 0, 6, 3, 6, [40, 120, 110]);
    pyramid(m, 0, 16, 0, 6, 3, [64, 217, 173]);
    for (let row = 0; row < 5; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        box(m, -2 + col * 4, 2 + row * 2.2, 4.55, 1.4, 1.0, 0.1, [140, 200, 255], { emissive: true });
      }
    }
    box(m, 0, 7, 4.6, 2.6, 2.6, 0.2, [255, 255, 255], { emissive: true });
    box(m, 1.1, 7.9, 4.75, 0.4, 0.4, 0.1, [255, 85, 102], { emissive: true });
    return m;
  };

  const makeAmbulance = () => {
    const m = mesh();
    const white = [240, 244, 248];
    const red = [200, 32, 46];
    box(m, 0, 0.18, 0, 4.8, 0.16, 2.0, [40, 48, 56]);                 // chassis
    box(m, -0.4, 0.34, 0, 4.0, 1.34, 1.9, white);                     // box body
    box(m, -0.4, 1.68, 0, 4.02, 0.16, 1.92, [226, 232, 238]);         // roof
    box(m, 1.75, 0.34, 0, 1.2, 0.96, 1.86, white);                    // cab
    box(m, 2.2, 0.62, 0, 0.24, 0.4, 1.7, [10, 40, 64]);               // windshield
    box(m, 1.75, 0.72, 0.92, 0.7, 0.34, 0.04, [10, 40, 64]);          // side windows
    box(m, 1.75, 0.72, -0.92, 0.7, 0.34, 0.04, [10, 40, 64]);
    box(m, -0.4, 0.95, 0, 4.04, 0.16, 1.94, red);                     // stripe
    for (const side of [0.96, -0.96]) {                               // crosses
      box(m, -0.4, 0.55, side, 0.42, 0.44, 0.02, red);
      box(m, -0.4, 0.68, side * 1.01, 0.16, 0.2, 0.02, white);
    }
    box(m, 1.1, 1.86, 0, 0.7, 0.16, 1.2, [220, 32, 46], { emissive: true });  // lightbar
    box(m, 1.1, 1.86, 0.4, 0.3, 0.18, 0.3, [31, 58, 138], { emissive: true });
    box(m, 2.32, 0.5, 0.55, 0.08, 0.2, 0.32, [255, 247, 204], { emissive: true });
    box(m, 2.32, 0.5, -0.55, 0.08, 0.2, 0.32, [255, 247, 204], { emissive: true });
    box(m, 2.3, 0.32, 0, 0.12, 0.12, 1.2, [60, 72, 84]);              // grille
    box(m, 2.26, 0.18, 0, 0.2, 0.14, 1.9, [72, 82, 92]);              // bumper
    box(m, -2.42, 0.5, 0.42, 0.06, 0.7, 0.34, [226, 232, 238]);       // rear doors
    box(m, -2.42, 0.5, -0.42, 0.06, 0.7, 0.34, [226, 232, 238]);
    box(m, -2.44, 0.95, 0, 0.04, 0.2, 0.9, [125, 211, 252], { emissive: true });
    [[-1.5, -1.0], [-1.5, 1.0], [1.5, -1.0], [1.5, 1.0]].forEach((p) => {
      box(m, p[0], 0, p[1], 0.7, 0.44, 0.3, [20, 24, 30]);
      box(m, p[0], 0.1, p[1], 0.34, 0.24, 0.32, [128, 138, 148]);
    });
    return m;
  };

  /* ---- stage definitions ------------------------------------------- */
  const STAGES = [
    { id: 1, title: 'Detect', sub: 'Impact + stop signature', cam: { theta: -0.7, phi: 1.04, radius: 30, target: [0, 4, -20] } },
    { id: 2, title: 'Hold', sub: '20-second cancel window', cam: { theta: -0.4, phi: 1.18, radius: 16, target: [0, 2.5, 0] } },
    { id: 3, title: 'Alert', sub: 'Crash-to-care packet', cam: { theta: 0.85, phi: 0.82, radius: 44, target: [16, 8, -14] } },
    { id: 4, title: 'Handshake', sub: 'Hospital desk', cam: { theta: 1.55, phi: 0.95, radius: 30, target: [40, 8, -38] } },
    { id: 5, title: 'Respond', sub: 'Golden hour dispatch', cam: { theta: 1.9, phi: 0.98, radius: 40, target: [20, 4, -19] } },
    { id: 6, title: 'Learn', sub: 'Drill logged', cam: { theta: -0.45, phi: 0.94, radius: 56, target: [4, 4, -14] } }
  ];
  const HOSPITALS = [
    { name: 'City Trauma Centre', pos: v3(40, 0, -38), primary: true },
    { name: 'Sunrise District Hospital', pos: v3(-42, 0, -30), primary: false }
  ];
  const CRASH = v3(0, 0, 0);
  const FOV = 0.9;

  /* ---- engine ------------------------------------------------------ */
  function createEngine(root) {
    const canvas = root.querySelector('[data-c3d-canvas]');
    const ctx = canvas.getContext('2d');

    /* Procedural material textures - real texture maps with no assets. */
    const makeTexture = (paint, size = 256) => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      paint(c.getContext('2d'), size);
      return c;
    };
    const asphaltTexture = makeTexture((t, n) => {
      t.fillStyle = '#1b2531';
      t.fillRect(0, 0, n, n);
      for (let i = 0; i < 7000; i += 1) {
        const g = 18 + Math.random() * 46;
        t.fillStyle = `rgba(${g},${g + 5},${g + 10},${0.12 + Math.random() * 0.4})`;
        t.fillRect(Math.random() * n, Math.random() * n, 1 + Math.random() * 2, 1 + Math.random() * 2);
      }
      for (let i = 0; i < 12; i += 1) {
        t.strokeStyle = 'rgba(6,9,13,0.55)';
        t.lineWidth = 1;
        t.beginPath();
        let x = Math.random() * n, y = Math.random() * n;
        t.moveTo(x, y);
        for (let s = 0; s < 6; s += 1) {
          x += Math.random() * 34 - 17;
          y += Math.random() * 34 - 17;
          t.lineTo(x, y);
        }
        t.stroke();
      }
    });
    let asphaltPattern = ctx.createPattern(asphaltTexture, 'repeat');

    /* Pre-rendered bloom sprite: much cheaper than per-face shadowBlur. */
    const glowSprite = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g2 = c.getContext('2d');
      const grad = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g2.fillStyle = grad;
      g2.fillRect(0, 0, 64, 64);
      return c;
    })();
    /* A real photo asphalt (CC0, Poly Haven) replaces the procedural map
       once decoded. Embedded as a data URI in assets/js/textures.js. */
    if (window.SETU_TEXTURES && window.SETU_TEXTURES.asphalt) {
      const photo = new Image();
      photo.onload = () => {
        const tile = document.createElement('canvas');
        tile.width = tile.height = 256;
        tile.getContext('2d').drawImage(photo, 0, 0, 256, 256);
        asphaltPattern = ctx.createPattern(tile, 'repeat');
      };
      photo.src = window.SETU_TEXTURES.asphalt;
    }
    const refs = {};
    root.querySelectorAll('[data-c3d-ref]').forEach((el) => { refs[el.dataset.c3dRef] = el; });

    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const state = {
      stage: 1,
      playing: true,
      reduced: reducedQuery.matches,
      t: 0,
      clock: 0,
      g: 0,
      speed: 62,
      impacted: false,
      impactT: 0,
      heroZ: -50,
      hospitalIndex: 0,
      accepted: false,
      cancelled: false,
      marks: { impact: null, alert: null, accept: null, arrive: null },
      ribbon: new Array(48).fill(0),
      shake: 0,
      skidFrom: null,
      v: 18.05,
      decel: 0,
      gPeak: 0,
      impactV: 0,
      bounce: 0,
      bounceV: 0,
      pitch: 0,
      yaw: 0,
      rain: [],
      stars: null,
      announcement: ''
    };

    const cam = {
      target: v3(0, 4, -20), theta: -0.7, phi: 1.04, radius: 30,
      dTarget: v3(0, 4, -20), dTheta: -0.7, dPhi: 1.04, dRadius: 30,
      pos: v3(0, 0, 0)
    };

    let raf = 0;
    let last = performance.now();
    let drag = null;
    let destroyed = false;
    let W = 0, H = 0, dpr = 1;

    /* -- resize -- */
    const resize = () => {
      // 1.5 keeps the diorama crisp while cutting fill cost on high-DPI phones.
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = canvas.clientWidth || 800;
      H = canvas.clientHeight || 480;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    };

    /* -- camera -- */
    const camBasis = () => {
      const pos = cam.pos;
      const forward = vnorm(vsub(cam.target, pos));
      const right = vnorm(vcross(forward, v3(0, 1, 0)));
      const up = vcross(right, forward);
      return { forward, right, up };
    };

    const project = (p, basis) => {
      const rel = vsub(p, cam.pos);
      const z = vdot(rel, basis.forward);
      if (z < 0.8) return null;
      const focal = (H * 0.5) / Math.tan(FOV * 0.5);
      return {
        x: W / 2 + (vdot(rel, basis.right) / z) * focal,
        y: H / 2 - (vdot(rel, basis.up) / z) * focal,
        z,
        scale: focal / z
      };
    };

    /* -- scene objects -- */
    /* Convert a baked GLB mesh (Kenney, CC0) into the renderer's format. */
    const fromModel = (key) => {
      const data = window.SETU_MODELS && window.SETU_MODELS[key];
      if (!data || !Array.isArray(data.v) || !Array.isArray(data.f)) return null;
      const m = mesh();
      for (let i = 0; i < data.v.length; i += 3) m.verts.push(v3(data.v[i], data.v[i + 1], data.v[i + 2]));
      data.f.forEach((f) => m.faces.push({ idx: [f[0], f[1], f[2]], color: [f[3], f[4], f[5]], emissive: false }));
      return m;
    };

    const hospitalMesh = makeHospital();
    const carMesh = fromModel('sedan') || makeCar(PALETTE.car, 1);
    const altCarMesh = makeCar(PALETTE.carAlt, 0.9);
    const ambulanceMesh = fromModel('ambulance') || makeAmbulance();

    /* roadside dressing: layered trees and street lamps */
    const treeMeshes = [makeTree(0), makeTree(1), makeTree(2)];
    const lampMesh = makeLamp();
    const treeSpots = [];
    const lampSpots = [];
    let envSeed = 11;
    const envRand = () => { envSeed = (envSeed * 16807) % 2147483647; return (envSeed - 1) / 2147483646; };
    for (let i = 0; i < 12; i += 1) {
      const side = i % 2 ? 1 : -1;
      treeSpots.push({
        mesh: treeMeshes[i % 3],
        pos: v3(side * (11 + envRand() * 12), 0, -55 + envRand() * 110),
        heading: envRand() * Math.PI
      });
    }
    for (let i = 0; i < 8; i += 1) {
      lampSpots.push({
        mesh: lampMesh,
        pos: v3(i % 2 ? -8.4 : 8.4, 0, -48 + i * 14),
        heading: i % 2 ? 0 : Math.PI
      });
    }

    const objects = () => {
      const list = [];
      const heroPos = v3(0, state.bounce || 0, state.heroZ);
      // The car mesh is long along X and drives along +Z, so face -90deg.
      list.push({ mesh: carMesh, pos: heroPos, heading: -Math.PI / 2 + (state.yaw || 0), pitch: state.pitch || 0, kind: 'hero', shadow: 2.4 });

      if (!state.reduced) {
        const z1 = -70 + ((state.clock * 14) % 140);
        list.push({ mesh: altCarMesh, pos: v3(-3.2, 0, z1), heading: -Math.PI / 2, kind: 'traffic', shadow: 2.2 });
        const x1 = -70 + ((state.clock * 9 + 40) % 140);
        list.push({ mesh: altCarMesh, pos: v3(x1, 0, 3.2), heading: 0, kind: 'traffic', shadow: 2.2 });
      }
      HOSPITALS.forEach((hp, i) => {
        list.push({ mesh: hospitalMesh, pos: hp.pos, heading: 0, kind: i === 0 ? 'hospital' : 'hospital2', shadow: i === 0 ? 9 : 8 });
      });
      treeSpots.forEach((spot) => list.push({ mesh: spot.mesh, pos: spot.pos, heading: spot.heading, kind: 'tree', shadow: 1.4 }));
      lampSpots.forEach((spot) => list.push({ mesh: spot.mesh, pos: spot.pos, heading: spot.heading, kind: 'lamp', shadow: 0.5 }));
      if (state.stage >= 5) {
        const p = clamp(state.t / 6, 0, 1);
        const route = [HOSPITALS[0].pos, v3(40, 0, 0), v3(0, 0, 0)];
        const seg = p < 0.6 ? 0 : 1;
        const local = p < 0.6 ? p / 0.6 : (p - 0.6) / 0.4;
        const a = route[seg], b = route[seg + 1];
        // Segment 0 heads +Z, segment 1 heads -X.
        list.push({ mesh: ambulanceMesh, pos: vlerp(a, b, local), heading: seg === 0 ? -Math.PI / 2 : Math.PI, kind: 'ambulance', shadow: 2.6 });
      }
      return list;
    };

    /* -- projection of one mesh -- */
    const collectFaces = (basis, out, list) => {
      const light = vnorm(v3(-0.35, 0.85, 0.4));
      list.forEach((obj) => {
        const transformed = obj.mesh.verts.map((v) => vadd(obj.pos, rotX(rotY(v, obj.heading || 0), obj.pitch || 0)));
        /* Project each shared vertex once, not once per face. */
        const projected = transformed.map((p) => project(p, basis));
        const glossy = obj.kind === 'hero' || obj.kind === 'ambulance' || obj.kind === 'hospital' || obj.kind === 'hospital2';
        obj.mesh.faces.forEach((face) => {
          const pts = face.idx.map((i) => projected[i]);
          if (pts.some((p) => !p)) return;
          const w0 = transformed[face.idx[0]];
          const w1 = transformed[face.idx[1]];
          const w2 = transformed[face.idx[2]];
          const n = vnorm(vcross(vsub(w1, w0), vsub(w2, w0)));
          const viewDir = vnorm(vsub(cam.pos, w0));
          const diff = Math.max(0, vdot(n, light));
          const half = vnorm(vadd(light, viewDir));
          const spec = Math.pow(Math.max(0, vdot(n, half)), 26) * (glossy ? 0.26 : 0.05);
          const rim = Math.pow(1 - Math.max(0, vdot(n, viewDir)), 3) * 0.1;
          const k = 0.3 + 0.7 * diff;
          const depth = pts.reduce((s, p) => s + p.z, 0) / pts.length;
          const fog = clamp((depth - 20) / 95, 0, 0.62);
          out.push({
            pts,
            z: depth,
            fill: face.emissive ? rgba(face.color, 0.95) : shadeSpec(face.color, k, spec, rim, fog),
            glow: face.emissive ? 0.26 : 0,
            kind: obj.kind
          });
        });
      });
    };

    /* -- canvas helpers -- */
    /* Map a tiled texture onto a projected quad (affine approximation, clipped). */
    const texturedQuad = (basis, world, pattern, ru, rv) => {
      const pts = world.map((p) => project(p, basis));
      if (pts.some((p) => !p)) return;
      const p0 = pts[0], p1 = pts[1], p3 = pts[3];
      const tw = 256 * ru, th = 256 * rv;
      const a = (p1.x - p0.x) / tw, b = (p1.y - p0.y) / tw;
      const c = (p3.x - p0.x) / th, e = (p3.y - p0.y) / th;
      ctx.save();
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.clip();
      ctx.transform(a, b, c, e, p0.x, p0.y);
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, tw, th);
      /* night grade over the photo texture */
      ctx.fillStyle = 'rgba(4,9,16,0.62)';
      ctx.fillRect(0, 0, tw, th);
      ctx.restore();
    };

    const groundRing = (basis, center, radius, color, width, alpha) => {
      ctx.beginPath();
      let started = false;
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * TAU;
        const p = project(vadd(center, v3(Math.cos(a) * radius, 0.05, Math.sin(a) * radius)), basis);
        if (!p) { started = false; continue; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else { ctx.lineTo(p.x, p.y); }
      }
      ctx.strokeStyle = rgba(color, alpha);
      ctx.lineWidth = width;
      ctx.stroke();
    };

    const polyline = (basis, pts, color, width, alpha, dash) => {
      ctx.beginPath();
      let started = false;
      pts.forEach((pt) => {
        const p = project(pt, basis);
        if (!p) { started = false; return; }
        if (!started) { ctx.moveTo(p.x, p.y); started = true; } else { ctx.lineTo(p.x, p.y); }
      });
      ctx.setLineDash(dash || []);
      ctx.strokeStyle = rgba(color, alpha);
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.setLineDash([]);
    };

    const bezier = (a, b, c, t) => {
      const u = 1 - t;
      return v3(
        u * u * a.x + 2 * u * t * b.x + t * t * c.x,
        u * u * a.y + 2 * u * t * b.y + t * t * c.y,
        u * u * a.z + 2 * u * t * b.z + t * t * c.z
      );
    };

    const beacon = (basis, pos, color, intensity) => {
      const base = project(vadd(pos, v3(0, 0, 0)), basis);
      const top = project(vadd(pos, v3(0, 20, 0)), basis);
      if (!base || !top) return;
      const grad = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
      grad.addColorStop(0, rgba(color, 0));
      grad.addColorStop(1, rgba(color, 0.55 * intensity));
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(2, 10 * top.scale);
      ctx.beginPath();
      ctx.moveTo(base.x, base.y);
      ctx.lineTo(top.x, top.y);
      ctx.stroke();
      const glow = ctx.createRadialGradient(top.x, top.y, 0, top.x, top.y, 34 * clamp(top.scale, 0.4, 2) * intensity);
      glow.addColorStop(0, rgba(color, 0.85 * intensity));
      glow.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(top.x, top.y, 34 * clamp(top.scale, 0.4, 2) * intensity, 0, TAU);
      ctx.fill();
    };

    /* Soft contact shadow on the ground. */
    const blobShadow = (basis, pos, radius, alpha) => {
      const p = project(v3(pos.x, 0.02, pos.z), basis);
      if (!p) return;
      const rx = Math.max(8, radius * p.scale);
      const ry = rx * 0.38;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      grad.addColorStop(0, `rgba(2,6,10,${alpha})`);
      grad.addColorStop(1, 'rgba(2,6,10,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, TAU);
      ctx.fill();
      ctx.restore();
    };

    /* Wet-asphalt reflection streak under a light source. */
    const reflect = (basis, pos, color, length) => {
      const p = project(v3(pos.x, 0.02, pos.z), basis);
      if (!p) return;
      const len = Math.min(H * 0.35, length * p.scale * 22);
      const grad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + len);
      grad.addColorStop(0, rgba(color, 0.3));
      grad.addColorStop(0.45, rgba(color, 0.09));
      grad.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = grad;
      const w = Math.max(3, 10 * p.scale);
      ctx.fillRect(p.x - w / 2, p.y, w, len);
    };

    /* Headlight pool on the road ahead of the hero car. */
    const headlights = (basis) => {
      if (state.impacted) return;
      const z0 = state.heroZ + 1.9;
      const z1 = state.heroZ + 15;
      const nearL = project(v3(-0.75, 0.06, z0), basis);
      const nearR = project(v3(0.75, 0.06, z0), basis);
      const farL = project(v3(-3.4, 0.06, z1), basis);
      const farR = project(v3(3.4, 0.06, z1), basis);
      if (!nearL || !nearR || !farL || !farR) return;
      const grad = ctx.createLinearGradient(nearL.x, nearL.y, (farL.x + farR.x) / 2, (farL.y + farR.y) / 2);
      grad.addColorStop(0, 'rgba(255,242,196,0.2)');
      grad.addColorStop(1, 'rgba(255,242,196,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(nearL.x, nearL.y);
      ctx.lineTo(farL.x, farL.y);
      ctx.lineTo(farR.x, farR.y);
      ctx.lineTo(nearR.x, nearR.y);
      ctx.closePath();
      ctx.fill();
    };

    /* -- HUD refs update -- */
    const setText = (key, text) => { if (refs[key]) refs[key].textContent = text; };
    const announce = (text) => {
      state.announcement = text;
      if (refs.live) refs.live.textContent = text;
    };

    const stageDef = () => STAGES[state.stage - 1];

    const applyStage = (n, opts) => {
      const o = opts || {};
      const next = clamp(n, 1, 6);
      state.stage = next;
      state.t = 0;
      state.accepted = false;
      state.cancelled = false;
      if (next === 1) {
        state.impacted = false;
        state.heroZ = -50;
        state.g = 0;
        state.speed = 65;
        state.v = 18.05;        // 65 km/h in m/s
        state.decel = 0;
        state.gPeak = 0;
        state.impactV = 0;
        state.bounce = 0;
        state.bounceV = 0;
        state.pitch = 0;
        state.yaw = 0;
        state.skidFrom = null;
        state.marks = { impact: null, alert: null, accept: null, arrive: null };
        state.hospitalIndex = 0;
      }
      if (next === 2) state.marks.impact = state.marks.impact == null ? state.clock : state.marks.impact;
      if (next === 3) state.marks.alert = state.marks.alert == null ? state.clock : state.marks.alert;
      const def = STAGES[next - 1];
      cam.dTheta = def.cam.theta;
      cam.dPhi = def.cam.phi;
      cam.dRadius = def.cam.radius;
      cam.dTarget = v3(def.cam.target[0], def.cam.target[1], def.cam.target[2]);
      root.dataset.stage = String(next);
      root.querySelectorAll('[data-stage-btn]').forEach((btn) => {
        const active = Number(btn.dataset.stageBtn) === next;
        btn.setAttribute('aria-current', active ? 'true' : 'false');
        btn.classList.toggle('is-active', active);
      });
      setText('title', def.title);
      setText('sub', def.sub);
      setText('num', String(next).padStart(2, '0'));
      if (refs.tags) refs.tags.hidden = next !== 3;
      if (refs.summary) refs.summary.hidden = next !== 6;
      if (next === 6) renderSummary();
      if (!o.silent) announce(`Stage ${next}: ${def.title}. ${def.sub}.`);
    };

    const advance = () => {
      if (state.stage < 6) applyStage(state.stage + 1);
    };

    /* -- summary -- */
    const seconds = (a, b) => (a == null || b == null) ? null : Math.max(0, b - a);
    const renderSummary = () => {
      const crashToAlert = seconds(state.marks.impact, state.marks.alert);
      const alertToAccept = seconds(state.marks.alert, state.marks.accept);
      const total = state.marks.arrive != null && state.marks.impact != null ? state.marks.arrive - state.marks.impact : null;
      const set = (key, text) => { if (refs[key]) refs[key].textContent = text; };
      set('sumCrash', crashToAlert == null ? 'not timed' : crashToAlert.toFixed(1) + 's');
      set('sumAccept', alertToAccept == null ? 'not timed' : alertToAccept.toFixed(1) + 's');
      set('sumTotal', total == null ? 'not timed' : total.toFixed(1) + 's');
      set('sumTarget', crashToAlert == null || alertToAccept == null
        ? 'not measured'
        : (crashToAlert <= 60 && alertToAccept <= 120 ? 'within design targets' : 'outside design targets'));
    };

    /* -- CSV export -- */
    const exportCSV = () => {
      const rows = [
        ['metric', 'value', 'unit', 'source'],
        ['g_peak', state.gPeak ? state.gPeak.toFixed(1) : '', 'g', 'sandbox'],
        ['impact_speed', state.impactV ? (state.impactV * 3.6).toFixed(0) : '', 'km/h', 'sandbox'],
        ['speed_before', '65', 'km/h', 'sandbox'],
        ['speed_after', '0', 'km/h', 'sandbox'],
        ['crash_to_alert', state.marks.impact == null || state.marks.alert == null ? '' : (state.marks.alert - state.marks.impact).toFixed(1), 's', 'sandbox'],
        ['alert_to_accept', state.marks.alert == null || state.marks.accept == null ? '' : (state.marks.accept - state.marks.alert).toFixed(1), 's', 'sandbox'],
        ['hospital', HOSPITALS[state.hospitalIndex].name, '', 'sample']
      ];
      const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      GL.util.downloadFile('setu-cinematic-drill.csv', csv, 'text/csv;charset=utf-8');
      announce('Drill metrics exported as CSV.');
    };

    /* The impact is shared by the physical crossing and the test trigger. */
    const impactAt = () => {
      if (state.impacted) return;
      state.impacted = true;
      state.impactT = state.t;
      state.impactV = state.v;
      state.gPeak = (state.impactV / 0.2) / 9.81; // 0.2 s crumple
      state.bounceV = -1.6;
      state.yaw = 0.05;
      state.shake = 1;
      state.marks.impact = state.clock;
      announce(`Impact detected · ${state.gPeak.toFixed(1)}g · stop signature confirmed. Cancel window opening.`);
    };

    /* -- per-frame update -- */
    const update = (dt) => {
      state.clock += dt;
      state.t += dt;

      if (state.stage === 1) {
        if (!state.impacted) {
          /* Real kinematics, 1 world unit = 1 m: cruise, then brake at
             0.73g. The impact G is derived from the remaining speed and a
             0.2 s crumple, not hardcoded. */
          const brakeStart = 1.8;
          state.decel = state.t < brakeStart ? 0 : 7.2;
          state.v = Math.max(0, state.v - state.decel * dt);
          state.heroZ = Math.min(0, state.heroZ + state.v * dt);
          state.speed = state.v * 3.6;
          state.g = state.decel / 9.81;
          state.pitch = -state.decel * 0.01;
          if (state.decel > 0 && state.skidFrom == null) state.skidFrom = state.heroZ;
          if (state.heroZ >= 0) {
            state.heroZ = 0;
            impactAt();
          }
        } else {
          const since = state.t - state.impactT;
          state.g = state.gPeak * Math.exp(-since * 7);
          state.speed = 0;
          state.bounceV += (-state.bounce * 70 - state.bounceV * 9) * dt;
          state.bounce += state.bounceV * dt;
          state.pitch = state.bounce * 0.06;
          state.yaw = 0.05 * Math.exp(-since * 1.5);
        }
        if (state.playing && state.t >= 6) advance();
      } else if (state.stage === 2) {
        if (state.playing && state.t >= 20) advance();
      } else if (state.stage === 3) {
        if (state.playing && state.t >= 7) advance();
      } else if (state.stage === 4) {
        if (state.accepted && state.t >= 1.6) advance();
        else if (state.playing && state.t >= 20) {
          if (state.hospitalIndex === 0) {
            state.hospitalIndex = 1;
            state.t = 0;
            announce('No reply. Auto-passed to the secondary hospital.');
          } else {
            state.accepted = true;
            state.marks.accept = state.clock;
            announce('Secondary hospital accepted. Dispatch starting.');
          }
        }
      } else if (state.stage === 5) {
        if (state.playing && state.t >= 8) { state.marks.arrive = state.clock; advance(); }
      }

      if (state.stage >= 3 && state.marks.accept == null && state.accepted) state.marks.accept = state.clock;

      /* camera damping */
      if (state.stage === 2 && !state.reduced) cam.dTheta += dt * 0.12;
      const k = state.reduced ? 1 : 1 - Math.pow(0.0025, dt);
      cam.target = vlerp(cam.target, cam.dTarget, k);
      cam.theta = lerp(cam.theta, cam.dTheta, k);
      cam.phi = lerp(cam.phi, cam.dPhi, k);
      cam.radius = lerp(cam.radius, cam.dRadius, k);
      if (state.stage === 1 && !state.impacted) {
        cam.dTarget = v3(0, 3, state.heroZ + 6);
      } else if (state.stage === 1) {
        cam.dTarget = v3(0, 3, 0);
      }
      cam.pos = vadd(cam.target, v3(
        Math.sin(cam.phi) * Math.cos(cam.theta) * cam.radius,
        Math.cos(cam.phi) * cam.radius,
        Math.sin(cam.phi) * Math.sin(cam.theta) * cam.radius
      ));

      /* ribbon samples */
      state.ribbon.push(state.g);
      state.ribbon.shift();

      /* impact aftermath: camera shake, skid growth, rain */
      state.shake *= Math.pow(0.12, dt);
      if (state.shake < 0.01) state.shake = 0;
      if (!state.reduced) {
        if (!state.rain.length) {
          for (let i = 0; i < 90; i += 1) {
            state.rain.push({ x: Math.random(), y: Math.random(), len: 0.5 + Math.random(), sp: 0.6 + Math.random() * 0.8 });
          }
        }
        state.rain.forEach((drop) => {
          drop.y += dt * drop.sp;
          drop.x -= dt * 0.06 * drop.sp;
          if (drop.y > 1.1) { drop.y = -0.1; drop.x = Math.random(); }
          if (drop.x < -0.05) drop.x = 1.05;
        });
      }

      /* HUD */
      setText('g', state.g.toFixed(1) + 'g');
      setText('speed', Math.round(state.speed) + ' km/h');
      const timerLabel = state.stage === 2 ? 'CANCEL WINDOW' : state.stage === 4 ? 'HOSPITAL REPLY' : state.stage === 5 ? 'ETA' : 'WINDOW';
      setText('timerLabel', timerLabel);
      if (state.stage === 2) setText('timer', Math.max(0, Math.ceil(20 - state.t)) + 's');
      else if (state.stage === 4) setText('timer', state.accepted ? 'accepted' : Math.max(0, Math.ceil(20 - state.t)) + 's');
      else if (state.stage === 5) setText('timer', Math.max(0, Math.ceil(8 - state.t)) + 's');
      else setText('timer', '--');
      setText('hospital', HOSPITALS[state.hospitalIndex].name);
      setText('stageSummary', `Stage ${state.stage} of 6 · ${stageDef().title} · ${stageDef().sub}`);
    };

    /* -- draw -- */
    const draw = () => {
      const basis = camBasis();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#071019');
      bg.addColorStop(0.55, '#0a1622');
      bg.addColorStop(1, '#050a10');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      /* night sky: stars and a warm horizon haze */
      if (!state.stars) {
        state.stars = [];
        for (let i = 0; i < 80; i += 1) {
          state.stars.push({ x: Math.random(), y: Math.random() * 0.42, r: 0.3 + Math.random() * 1.1, a: 0.12 + Math.random() * 0.45 });
        }
      }
      state.stars.forEach((st) => {
        ctx.fillStyle = `rgba(210,230,255,${st.a})`;
        ctx.beginPath();
        ctx.arc(st.x * W, st.y * H, st.r, 0, TAU);
        ctx.fill();
      });

      /* moon glow */
      const moonX = W * 0.8, moonY = H * 0.14;
      const moonGlow = ctx.createRadialGradient(moonX, moonY, 0, moonX, moonY, Math.max(W, H) * 0.14);
      moonGlow.addColorStop(0, 'rgba(210,230,255,0.10)');
      moonGlow.addColorStop(1, 'rgba(210,230,255,0)');
      ctx.fillStyle = moonGlow;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(226,238,255,0.38)';
      ctx.beginPath();
      ctx.arc(moonX, moonY, Math.min(W, H) * 0.022, 0, TAU);
      ctx.fill();
      const horizon = ctx.createLinearGradient(0, H * 0.3, 0, H * 0.62);
      horizon.addColorStop(0, 'rgba(242,193,78,0)');
      horizon.addColorStop(0.5, 'rgba(242,193,78,0.09)');
      horizon.addColorStop(1, 'rgba(242,193,78,0)');
      ctx.fillStyle = horizon;
      ctx.fillRect(0, H * 0.3, W, H * 0.32);

      /* impact camera shake: scene only, never the HUD */
      const shakeX = state.shake ? (Math.random() - 0.5) * state.shake * 16 : 0;
      const shakeY = state.shake ? (Math.random() - 0.5) * state.shake * 11 : 0;
      ctx.save();
      ctx.translate(shakeX, shakeY);

      /* wireframe terrain */
      ctx.lineWidth = 1;
      for (let i = -60; i <= 60; i += 6) {
        const a1 = project(v3(i, 0, -60), basis), b1 = project(v3(i, 0, 60), basis);
        if (a1 && b1) {
          ctx.strokeStyle = 'rgba(64,217,173,0.07)';
          ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.lineTo(b1.x, b1.y); ctx.stroke();
        }
        const a2 = project(v3(-60, 0, i), basis), b2 = project(v3(60, 0, i), basis);
        if (a2 && b2) {
          ctx.strokeStyle = 'rgba(64,217,173,0.07)';
          ctx.beginPath(); ctx.moveTo(a2.x, a2.y); ctx.lineTo(b2.x, b2.y); ctx.stroke();
        }
      }

      /* roads: asphalt texture mapped onto the projected quads */
      texturedQuad(basis, [v3(-7, 0, -60), v3(7, 0, -60), v3(7, 0, 60), v3(-7, 0, 60)], asphaltPattern, 4, 30);
      texturedQuad(basis, [v3(-60, 0, -7), v3(60, 0, -7), v3(60, 0, 7), v3(-60, 0, 7)], asphaltPattern, 30, 4);
      /* road markings: edges, centre lines, lane dashes, crosswalks */
      const white = [226, 232, 238];
      const amber = [242, 193, 78];
      polyline(basis, [v3(-6.7, 0.04, -60), v3(-6.7, 0.04, 60)], white, 1.4, 0.5);
      polyline(basis, [v3(6.7, 0.04, -60), v3(6.7, 0.04, 60)], white, 1.4, 0.5);
      polyline(basis, [v3(-0.25, 0.04, -60), v3(-0.25, 0.04, 60)], amber, 1.2, 0.6);
      polyline(basis, [v3(0.25, 0.04, -60), v3(0.25, 0.04, 60)], amber, 1.2, 0.6);
      polyline(basis, [v3(-60, 0.04, -6.7), v3(60, 0.04, -6.7)], white, 1.4, 0.45);
      polyline(basis, [v3(-60, 0.04, 6.7), v3(60, 0.04, 6.7)], white, 1.4, 0.45);
      polyline(basis, [v3(-60, 0.04, 0), v3(60, 0.04, 0)], amber, 1.2, 0.5);
      for (let z = -56; z <= 56; z += 8) {
        polyline(basis, [v3(-3.6, 0.04, z), v3(-3.6, 0.04, z + 4)], white, 1, 0.35);
        polyline(basis, [v3(3.6, 0.04, z), v3(3.6, 0.04, z + 4)], white, 1, 0.35);
      }
      for (let x = -56; x <= 56; x += 8) {
        polyline(basis, [v3(x, 0.04, -3.6), v3(x + 4, 0.04, -3.6)], white, 1, 0.3);
        polyline(basis, [v3(x, 0.04, 3.6), v3(x + 4, 0.04, 3.6)], white, 1, 0.3);
      }
      for (let x = -6; x <= 6; x += 1.6) {
        polyline(basis, [v3(x, 0.05, 7.4), v3(x, 0.05, 9.6)], white, 1.4, 0.55);
        polyline(basis, [v3(x, 0.05, -7.4), v3(x, 0.05, -9.6)], white, 1.4, 0.55);
      }
      for (let z = -6; z <= 6; z += 1.6) {
        polyline(basis, [v3(7.4, 0.05, z), v3(9.6, 0.05, z)], white, 1.4, 0.55);
        polyline(basis, [v3(-7.4, 0.05, z), v3(-9.6, 0.05, z)], white, 1.4, 0.55);
      }

      /* wet-road reflections, contact shadows and headlights */
      HOSPITALS.forEach((hp, i) => reflect(basis, hp.pos, i === 0 ? [64, 217, 173] : [104, 168, 255], 2.2));
      lampSpots.forEach((spot) => reflect(basis, spot.pos, [255, 223, 144], 0.9));
      const objList = objects();
      objList.forEach((obj) => { if (obj.shadow) blobShadow(basis, obj.pos, obj.shadow, 0.42); });
      headlights(basis);

      /* 3D faces, depth sorted */
      const faces = [];
      collectFaces(basis, faces, objList);
      faces.sort((a, b) => b.z - a.z);
      faces.forEach((f) => {
        ctx.beginPath();
        f.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
        ctx.closePath();
        ctx.fillStyle = f.fill;
        ctx.fill();
        if (f.glow) {
          const cx = (f.pts[0].x + f.pts[1].x + f.pts[2].x) / 3;
          const cy = (f.pts[0].y + f.pts[1].y + f.pts[2].y) / 3;
          const size = Math.min(52, Math.max(10, 9 * (f.pts[0].scale || 1)));
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = f.glow;
          ctx.drawImage(glowSprite, cx - size / 2, cy - size / 2, size, size);
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.strokeStyle = 'rgba(2,6,10,0.35)';
        ctx.lineWidth = 0.6;
        ctx.stroke();
      });

      /* hospital beacons */
      HOSPITALS.forEach((hp, i) => {
        const intensity = state.stage >= 3 ? (i === state.hospitalIndex ? 1 : 0.45) : 0.3;
        beacon(basis, vadd(hp.pos, v3(0, 16, 0)), i === 0 ? [64, 217, 173] : [104, 168, 255], intensity);
      });

      /* ambulance route (stage 5+) */
      if (state.stage >= 5) {
        polyline(basis, [HOSPITALS[0].pos, v3(40, 0.4, 0), v3(0, 0.4, 0)], [64, 217, 173], 3, 0.55, [10, 8]);
      }

      /* telemetry beam (stage 3+) */
      if (state.stage >= 3) {
        const p = state.stage === 3 ? clamp(state.t / 2, 0, 1) : 1;
        const from = v3(0, 3, 0);
        const to = vadd(HOSPITALS[0].pos, v3(0, 20, 0));
        const ctrl = v3(24, 30, -16);
        const pts = [];
        for (let i = 0; i <= 40 * p; i++) pts.push(bezier(from, ctrl, to, i / 40));
        polyline(basis, pts, [104, 168, 255], 2.4, 0.85);
        if (p > 0.98) {
          const packetT = (state.clock * 0.55) % 1;
          const packet = bezier(from, ctrl, to, packetT);
          const pp = project(packet, basis);
          if (pp) {
            const glow = ctx.createRadialGradient(pp.x, pp.y, 0, pp.x, pp.y, 12);
            glow.addColorStop(0, 'rgba(180,225,255,0.95)');
            glow.addColorStop(1, 'rgba(104,168,255,0)');
            ctx.fillStyle = glow;
            ctx.beginPath(); ctx.arc(pp.x, pp.y, 12, 0, TAU); ctx.fill();
          }
        }
      }

      /* crash marker + shockwave (stage 1+) */
      if (state.impacted || state.stage >= 2) {
        const since = state.impacted ? state.t - state.impactT : 99;
        if (since < 2.2) {
          groundRing(basis, CRASH, 2 + since * 16, [255, 85, 102], 3, clamp(1 - since / 2.2, 0, 1));
          groundRing(basis, CRASH, 1 + since * 9, [242, 193, 78], 2, clamp(0.8 - since / 3, 0, 1));
        }
        groundRing(basis, CRASH, 2.4, [255, 85, 102], 1.4, 0.5);
        const pin = project(v3(0, 1.2, 0), basis);
        if (pin) {
          const glow = ctx.createRadialGradient(pin.x, pin.y, 0, pin.x, pin.y, 26);
          glow.addColorStop(0, 'rgba(255,85,102,0.8)');
          glow.addColorStop(1, 'rgba(255,85,102,0)');
          ctx.fillStyle = glow;
          ctx.beginPath(); ctx.arc(pin.x, pin.y, 26, 0, TAU); ctx.fill();
        }
      }

      /* countdown ring (stage 2) */
      if (state.stage === 2) {
        const p = project(v3(0, 1.6, 0), basis);
        if (p) {
          const r = 52;
          const remain = clamp(1 - state.t / 20, 0, 1);
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * remain);
          ctx.strokeStyle = 'rgba(255,184,77,0.92)';
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, TAU);
          ctx.strokeStyle = 'rgba(255,184,77,0.18)';
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.fillStyle = 'rgba(255,184,77,0.95)';
          ctx.font = '600 15px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(Math.max(0, Math.ceil(20 - state.t)) + 's', p.x, p.y + 5);
        }
      }

      /* G-force ribbon (stage 1) */
      if (state.impacted && state.stage === 1) {
        const anchor = project(v3(0, 4.5, 0), basis);
        if (anchor) {
          const w = 120, hgt = 40, x0 = anchor.x - w / 2, y0 = anchor.y - hgt;
          ctx.fillStyle = 'rgba(7,16,25,0.72)';
          ctx.strokeStyle = 'rgba(255,85,102,0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x0, y0, w, hgt, 6); else ctx.rect(x0, y0, w, hgt);
          ctx.fill(); ctx.stroke();
          ctx.beginPath();
          state.ribbon.forEach((g, i) => {
            const x = x0 + (i / (state.ribbon.length - 1)) * w;
            const y = y0 + hgt - clamp(g / 5, 0, 1) * (hgt - 6) - 3;
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          });
          ctx.strokeStyle = '#ff5566';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fillStyle = 'rgba(238,244,248,0.8)';
          ctx.font = '500 8px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText('ACCELEROMETER · g', x0 + 6, y0 + 10);
        }
      }

      /* labels */
      const hosp = project(vadd(HOSPITALS[0].pos, v3(0, 23, 0)), basis);
      if (hosp) {
        ctx.fillStyle = 'rgba(64,217,173,0.9)';
        ctx.font = '500 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('TRAUMA CENTRE', hosp.x, hosp.y);
      }
      const nh = project(v3(-2, 1, 10), basis);
      if (nh) {
        ctx.fillStyle = 'rgba(159,179,196,0.75)';
        ctx.font = '500 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText('NH-48', nh.x, nh.y);
      }

      /* skid marks from the real braking distance, plus foreground rain */
      if (state.skidFrom != null) {
        const from = state.skidFrom;
        const to = state.heroZ - 1.6;
        if (from > to) {
          polyline(basis, [v3(-0.7, 0.03, from), v3(-0.7, 0.03, to)], [6, 8, 10], 3.2, 0.6);
          polyline(basis, [v3(0.7, 0.03, from), v3(0.7, 0.03, to)], [6, 8, 10], 3.2, 0.6);
        }
      }
      if (!state.reduced && state.rain.length) {
        ctx.strokeStyle = 'rgba(160,200,230,0.16)';
        ctx.lineWidth = 1;
        state.rain.forEach((drop) => {
          const x = drop.x * W;
          const y = drop.y * H;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - 6 * drop.sp, y + 26 * drop.len);
          ctx.stroke();
        });
      }
      ctx.restore();

      /* cinematic grade: cool highlights, warm ground */
      ctx.globalCompositeOperation = 'overlay';
      const grade = ctx.createLinearGradient(0, 0, 0, H);
      grade.addColorStop(0, 'rgba(40,90,150,0.08)');
      grade.addColorStop(1, 'rgba(180,110,40,0.06)');
      ctx.fillStyle = grade;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';

      /* vignette */
      const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.85);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    };

    /* -- loop -- */
    const loop = (now) => {
      if (destroyed) return;
      if (!root.isConnected) { destroy(); return; }
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      update(dt);
      draw();
      raf = requestAnimationFrame(loop);
    };

    /* -- controls -- */
    const onPointerDown = (e) => {
      drag = { x: e.clientX, y: e.clientY };
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      canvas.focus();
    };
    const onPointerMove = (e) => {
      if (!drag) return;
      cam.dTheta -= (e.clientX - drag.x) * 0.006;
      cam.dPhi = clamp(cam.dPhi - (e.clientY - drag.y) * 0.005, 0.32, 1.45);
      drag = { x: e.clientX, y: e.clientY };
    };
    const onPointerUp = () => { drag = null; };
    const onWheel = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      cam.dRadius = clamp(cam.dRadius * (1 + e.deltaY * 0.001), 9, 85);
    };
    const onKeyDown = (e) => {
      const keys = { ArrowLeft: [0.14, 0], ArrowRight: [-0.14, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] };
      if (keys[e.key]) {
        e.preventDefault();
        cam.dTheta += keys[e.key][0];
        cam.dPhi = clamp(cam.dPhi + keys[e.key][1], 0.32, 1.45);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault(); cam.dRadius = clamp(cam.dRadius * 0.88, 9, 85);
      } else if (e.key === '-') {
        e.preventDefault(); cam.dRadius = clamp(cam.dRadius * 1.14, 9, 85);
      } else if (e.key === 'Home') {
        e.preventDefault(); resetCamera();
      }
    };

    const resetCamera = () => {
      const def = stageDef();
      cam.dTheta = def.cam.theta;
      cam.dPhi = def.cam.phi;
      cam.dRadius = def.cam.radius;
      cam.dTarget = v3(def.cam.target[0], def.cam.target[1], def.cam.target[2]);
      announce('Camera reset.');
    };

    const bind = () => {
      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointercancel', onPointerUp);
      canvas.addEventListener('wheel', onWheel, { passive: false });
      canvas.addEventListener('keydown', onKeyDown);
      window.addEventListener('resize', resize);
    };

    const unbind = () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', resize);
    };

    const wireUI = () => {
      root.querySelectorAll('[data-stage-btn]').forEach((btn) => {
        btn.addEventListener('click', () => applyStage(Number(btn.dataset.stageBtn)));
      });
      const timeline = root.querySelector('[data-c3d-timeline]');
      if (timeline) {
        timeline.addEventListener('keydown', (e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          e.preventDefault();
          const btns = Array.from(timeline.querySelectorAll('[data-stage-btn]'));
          const i = btns.indexOf(document.activeElement);
          const next = clamp(i + (e.key === 'ArrowRight' ? 1 : -1), 0, btns.length - 1);
          btns[next].focus();
        });
      }
      const play = root.querySelector('[data-c3d-play]');
      if (play) {
        play.addEventListener('click', () => {
          state.playing = !state.playing;
          play.setAttribute('aria-pressed', state.playing ? 'true' : 'false');
          play.classList.toggle('is-on', state.playing);
          play.textContent = state.playing ? 'Auto-play on' : 'Auto-play off';
          announce(state.playing ? 'Auto-play on.' : 'Auto-play paused.');
        });
      }
      const crash = root.querySelector('[data-c3d-crash]');
      if (crash) {
        crash.addEventListener('click', () => {
          applyStage(1, { silent: true });
          state.t = 2.49;
          state.heroZ = 0;
          state.v = 8.6; // ~31 km/h at the moment of impact
          impactAt();
        });
      }
      const cancel = root.querySelector('[data-c3d-cancel]');
      if (cancel) {
        cancel.addEventListener('click', () => {
          state.cancelled = true;
          announce('False alarm cancelled. Nothing was sent.');
          applyStage(1);
        });
      }
      const cont = root.querySelector('[data-c3d-continue]');
      if (cont) {
        cont.addEventListener('click', () => {
          if (state.stage === 2) applyStage(3);
        });
      }
      const accept = root.querySelector('[data-c3d-accept]');
      if (accept) {
        accept.addEventListener('click', () => {
          if (state.stage !== 4) return;
          state.accepted = true;
          state.marks.accept = state.clock;
          announce(HOSPITALS[state.hospitalIndex].name + ' accepted the alert. Preparing dispatch.');
        });
      }
      const pass = root.querySelector('[data-c3d-pass]');
      if (pass) {
        pass.addEventListener('click', () => {
          if (state.stage !== 4) return;
          state.hospitalIndex = state.hospitalIndex === 0 ? 1 : 0;
          state.t = 0;
          announce('Passed to ' + HOSPITALS[state.hospitalIndex].name + '.');
        });
      }
      const reset = root.querySelector('[data-c3d-reset]');
      if (reset) reset.addEventListener('click', resetCamera);
      const zin = root.querySelector('[data-c3d-zoom-in]');
      if (zin) zin.addEventListener('click', () => { cam.dRadius = clamp(cam.dRadius * 0.85, 9, 85); });
      const zout = root.querySelector('[data-c3d-zoom-out]');
      if (zout) zout.addEventListener('click', () => { cam.dRadius = clamp(cam.dRadius * 1.18, 9, 85); });
      const reduce = root.querySelector('[data-c3d-reduce]');
      if (reduce) {
        reduce.checked = state.reduced;
        reduce.addEventListener('change', () => {
          state.reduced = reduce.checked;
          root.classList.toggle('is-reduced', state.reduced);
          announce(state.reduced ? 'Reduced motion on.' : 'Reduced motion off.');
        });
      }
      const replay = root.querySelector('[data-c3d-replay]');
      if (replay) replay.addEventListener('click', () => applyStage(1));
      const exp = root.querySelector('[data-c3d-export]');
      if (exp) exp.addEventListener('click', exportCSV);
    };

    /* -- lifecycle -- */
    function start() {
      resize();
      root.classList.toggle('is-reduced', state.reduced);
      applyStage(1, { silent: true });
      wireUI();
      bind();
      last = performance.now();
      raf = requestAnimationFrame(loop);
    }

    function destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      unbind();
    }

    /* Test hooks: deterministic stepping at 60 Hz for automated checks. */
    const debugSim = (seconds) => {
      const step = 1 / 60;
      for (let s = 0; s < seconds; s += step) update(step);
      draw();
    };
    const debugState = () => ({
      t: state.t, v: state.v, speed: state.speed, g: state.g,
      gPeak: state.gPeak, impacted: state.impacted, heroZ: state.heroZ,
      stage: state.stage, pitch: state.pitch
    });

    return { start, destroy, debugSim, debugState };
  }

  /* ---- DOM for the view -------------------------------------------- */
  const stageButton = (s) => h('button', {
    class: 'c3d-stage' + (s.id === 1 ? ' is-active' : ''),
    type: 'button',
    'data-stage-btn': String(s.id),
    'aria-current': s.id === 1 ? 'true' : 'false'
  }, [
    h('span', { class: 'c3d-stage__num', text: String(s.id) }),
    h('span', { class: 'c3d-stage__label', text: s.title }),
    h('span', { class: 'sr-only', text: ` - ${s.sub}` })
  ]);

  const buildView = () => {
    const canvas = h('canvas', {
      class: 'c3d-canvas',
      'data-c3d-canvas': '',
      tabindex: '0',
      attrs: {
        role: 'img',
        'aria-label': 'Animated tactical diorama of a night highway intersection: a vehicle crashes, an alert travels to a trauma hospital, and an ambulance is dispatched. Use arrow keys to orbit, plus and minus to zoom.'
      }
    });

    const hud = h('div', { class: 'c3d-hud' }, [
      h('div', { class: 'c3d-stageinfo' }, [
        h('span', { class: 'c3d-stageinfo__num mono', 'data-c3d-ref': 'num', text: '01' }),
        h('div', {}, [
          h('b', { 'data-c3d-ref': 'title', text: 'Detect' }),
          h('span', { 'data-c3d-ref': 'sub', text: 'Impact + stop signature' })
        ])
      ]),
      h('div', { class: 'c3d-readouts' }, [
        h('div', {}, [h('span', { text: 'G-FORCE' }), h('b', { class: 'mono', 'data-c3d-ref': 'g', text: '0.0g' })]),
        h('div', {}, [h('span', { text: 'GPS SPEED' }), h('b', { class: 'mono', 'data-c3d-ref': 'speed', text: '62 km/h' })]),
        h('div', {}, [h('span', { 'data-c3d-ref': 'timerLabel', text: 'WINDOW' }), h('b', { class: 'mono', 'data-c3d-ref': 'timer', text: '--' })])
      ]),
      h('div', { class: 'c3d-hospital' }, [
        h('span', { text: 'RECEIVING' }),
        h('b', { 'data-c3d-ref': 'hospital', text: 'City Trauma Centre' })
      ]),
      h('div', { class: 'c3d-tags', 'data-c3d-ref': 'tags', hidden: true }, [
        h('span', { class: 'c3d-tag' }, [h('i', { text: 'BLOOD' }), h('b', { text: 'O−' })]),
        h('span', { class: 'c3d-tag' }, [h('i', { text: 'ALLERGIES' }), h('b', { text: 'Penicillin' })]),
        h('span', { class: 'c3d-tag' }, [h('i', { text: 'INJURED' }), h('b', { text: '2' })])
      ])
    ]);

    const live = h('p', { class: 'c3d-live', 'data-c3d-ref': 'live', attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' } });

    const timeline = h('div', { class: 'c3d-timeline', 'data-c3d-timeline': '', attrs: { role: 'group', 'aria-label': 'Response stages' } }, [
      ...STAGES.map(stageButton),
      h('button', {
        class: 'c3d-play is-on',
        type: 'button',
        'data-c3d-play': '',
        'aria-pressed': 'true'
      }, ['Auto-play on'])
    ]);

    const controls = h('div', { class: 'c3d-controls' }, [
      h('button', { class: 'btn btn--danger btn--tiny', type: 'button', 'data-c3d-crash': '' }, ['Simulate crash']),
      h('button', { class: 'btn btn--ghost btn--tiny', type: 'button', 'data-c3d-cancel': '' }, ['Cancel false alarm']),
      h('button', { class: 'btn btn--ghost btn--tiny', type: 'button', 'data-c3d-continue': '' }, ['Continue to alert']),
      h('button', { class: 'btn btn--success btn--tiny', type: 'button', 'data-c3d-accept': '' }, ['Accept at hospital']),
      h('button', { class: 'btn btn--ghost btn--tiny', type: 'button', 'data-c3d-pass': '' }, ['Pass to next hospital']),
      h('button', { class: 'btn btn--ghost btn--tiny', type: 'button', 'data-c3d-reset': '' }, ['Reset camera']),
      h('button', { class: 'c3d-zoom', type: 'button', 'data-c3d-zoom-in': '', attrs: { 'aria-label': 'Zoom in (+)' } }, ['+']),
      h('button', { class: 'c3d-zoom', type: 'button', 'data-c3d-zoom-out': '', attrs: { 'aria-label': 'Zoom out (−)' } }, ['−']),
      h('label', { class: 'c3d-switch' }, [
        h('input', { type: 'checkbox', 'data-c3d-reduce': '' }),
        h('span', { text: 'Reduce motion' })
      ])
    ]);

    const summary = h('div', { class: 'c3d-summary', 'data-c3d-ref': 'summary', hidden: true }, [
      h('div', { class: 'c3d-summary__head' }, [
        h('p', { class: 'eyebrow', text: 'Drill logged' }),
        h('h2', { text: 'The handshake, measured.' }),
        h('p', { text: 'Sandbox timings from this run. Sample data, not real emergency response.' })
      ]),
      h('div', { class: 'c3d-summary__grid' }, [
        h('div', {}, [h('span', { text: 'Crash → alert' }), h('b', { class: 'mono', 'data-c3d-ref': 'sumCrash', text: 'not timed' })]),
        h('div', {}, [h('span', { text: 'Alert → accepted' }), h('b', { class: 'mono', 'data-c3d-ref': 'sumAccept', text: 'not timed' })]),
        h('div', {}, [h('span', { text: 'Sandbox total' }), h('b', { class: 'mono', 'data-c3d-ref': 'sumTotal', text: 'not timed' })]),
        h('div', {}, [h('span', { text: 'Targets' }), h('b', { 'data-c3d-ref': 'sumTarget', text: 'not measured' })])
      ]),
      h('div', { class: 'c3d-summary__actions' }, [
        h('button', { class: 'btn btn--primary btn--tiny', type: 'button', 'data-c3d-replay': '' }, ['Replay sequence']),
        h('button', { class: 'btn btn--ghost btn--tiny', type: 'button', 'data-c3d-export': '' }, ['Export drill CSV'])
      ])
    ]);

    return h('div', { class: 'c3d', 'data-c3d-root': '', 'data-stage': '1' }, [
      h('div', { class: 'page-heading' }, [
        h('div', {}, [
          h('p', { class: 'eyebrow' }, [h('span', { class: 'dot dot--live' }), ' Command · cinematic replay']),
          h('h1', { text: 'Six moves. One bridge.' }),
          h('p', { text: 'An interactive tactical diorama of a night highway crash in India, synced to the Setu response loop. Drag to orbit, scroll the timeline, or jump to any stage.' })
        ]),
        h('div', { class: 'page-heading__meta' }, [h('span', { class: 'mono demo-date', text: 'V0.1.1 · CANVAS 2D · ZERO DEPS' })])
      ]),
      h('p', { class: 'c3d-disclaimer', role: 'note' }, [
        h('b', { text: 'SIMULATION ONLY' }), ' — Sample data. Not connected to 112 or real emergency services.'
      ]),
      h('div', { class: 'c3d-frame' }, [canvas, hud, live]),
      timeline,
      controls,
      summary,
      h('p', { class: 'c3d-foot' }, ['Zero-dependency Canvas 2D renderer with custom perspective projection, depth sorting and flat lighting. Keyboard: Tab to the canvas, arrow keys orbit, +/- zoom, Home resets.'])
    ]);
  };

  const render = () => buildView();
  const mounted = () => {
    if (GL.__c3dEngine) { try { GL.__c3dEngine.destroy(); } catch (e) {} }
    const root = document.querySelector('[data-c3d-root]');
    if (!root || !GL.__c3dFactory) return;
    GL.__c3dEngine = GL.__c3dFactory(root);
    GL.__c3dEngine.start();
  };
  const destroy = () => { if (GL.__c3dEngine) { GL.__c3dEngine.destroy(); GL.__c3dEngine = null; } };

  GL.__c3dFactory = createEngine;
  GL.views = GL.views || {};
  GL.views.cinematic3d = { render, mounted, destroy };
})(window.GL = window.GL || {});
