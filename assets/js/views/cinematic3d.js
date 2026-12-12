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
    [[-1.35, -0.82], [1.35, -0.82], [-1.35, 0.82], [1.35, 0.82]].forEach((p) => {
      box(m, p[0] * s, 0, p[1] * s, 0.62 * s, 0.4 * s, 0.24 * s, dark);
      box(m, p[0] * s, 0.1 * s, p[1] * s, 0.3 * s, 0.2 * s, 0.26 * s, [120, 130, 140]);
    });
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
    box(m, 0, 0.34, 0, 4.6, 1.5, 2.1, PALETTE.ambulance);
    box(m, -1.2, 1.84, 0, 1.4, 0.5, 1.8, [220, 38, 38], { emissive: true });
    box(m, 1.6, 1.6, 0, 0.9, 0.6, 1.9, [180, 200, 220]);
    [[-1.4, -0.9], [1.4, -0.9], [-1.4, 0.9], [1.4, 0.9]].forEach((p) => {
      box(m, p[0], 0, p[1], 0.62, 0.36, 0.32, [20, 24, 30]);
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
      dpr = Math.min(window.devicePixelRatio || 1, 2);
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
    const hospitalMesh = makeHospital();
    const carMesh = makeCar(PALETTE.car, 1);
    const altCarMesh = makeCar(PALETTE.carAlt, 0.9);
    const ambulanceMesh = makeAmbulance();

    const objects = () => {
      const list = [];
      const heroPos = v3(0, state.bounce || 0, state.heroZ);
      // The car mesh is long along X and drives along +Z, so face -90deg.
      list.push({ mesh: carMesh, pos: heroPos, heading: -Math.PI / 2 + (state.yaw || 0), pitch: state.pitch || 0, kind: 'hero' });

      if (!state.reduced) {
        const z1 = -70 + ((state.clock * 14) % 140);
        list.push({ mesh: altCarMesh, pos: v3(-3.2, 0, z1), heading: -Math.PI / 2, kind: 'traffic' });
        const x1 = -70 + ((state.clock * 9 + 40) % 140);
        list.push({ mesh: altCarMesh, pos: v3(x1, 0, 3.2), heading: 0, kind: 'traffic' });
      }
      HOSPITALS.forEach((hp, i) => {
        list.push({ mesh: hospitalMesh, pos: hp.pos, heading: 0, kind: i === 0 ? 'hospital' : 'hospital2' });
      });
      if (state.stage >= 5) {
        const p = clamp(state.t / 6, 0, 1);
        const route = [HOSPITALS[0].pos, v3(40, 0, 0), v3(0, 0, 0)];
        const seg = p < 0.6 ? 0 : 1;
        const local = p < 0.6 ? p / 0.6 : (p - 0.6) / 0.4;
        const a = route[seg], b = route[seg + 1];
        // Segment 0 heads +Z, segment 1 heads -X.
        list.push({ mesh: ambulanceMesh, pos: vlerp(a, b, local), heading: seg === 0 ? -Math.PI / 2 : Math.PI, kind: 'ambulance' });
      }
      return list;
    };

    /* -- projection of one mesh -- */
    const collectFaces = (basis, out) => {
      const light = vnorm(v3(-0.35, 0.85, 0.4));
      objects().forEach((obj) => {
        const transformed = obj.mesh.verts.map((v) => vadd(obj.pos, rotX(rotY(v, obj.heading || 0), obj.pitch || 0)));
        obj.mesh.faces.forEach((face) => {
          const world = face.idx.map((i) => transformed[i]);
          const pts = world.map((p) => project(p, basis));
          if (pts.some((p) => !p)) return;
          const n = vnorm(vcross(vsub(world[1], world[0]), vsub(world[2], world[0])));
          const lit = Math.abs(vdot(n, light));
          const k = 0.38 + 0.72 * lit;
          out.push({
            pts,
            z: pts.reduce((s, p) => s + p.z, 0) / pts.length,
            fill: face.emissive ? rgba(face.color, 0.95) : shade(face.color, k),
            glow: face.emissive ? 12 : 0,
            kind: obj.kind
          });
        });
      });
    };

    /* -- canvas helpers -- */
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

      /* roads */
      const roadColor = [22, 36, 50];
      polyline(basis, [v3(-7, 0.02, -60), v3(-7, 0.02, 60)], roadColor, 0, 0);
      const roadFaces = [];
      const addRoad = (a, b, c, d) => {
        const m = mesh();
        quad(m, a, b, c, d, roadColor);
        m.faces.forEach((f) => roadFaces.push(f));
        roadFaces.forEach((f) => {
          const pts = f.idx.map((i) => project(m.verts[i], basis));
          if (pts.some((p) => !p)) return;
          ctx.beginPath();
          pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
          ctx.closePath();
          ctx.fillStyle = 'rgb(22,36,50)';
          ctx.fill();
        });
      };
      addRoad(v3(-7, 0, -60), v3(7, 0, -60), v3(7, 0, 60), v3(-7, 0, 60));
      addRoad(v3(-60, 0, -7), v3(60, 0, -7), v3(60, 0, 7), v3(-60, 0, 7));
      /* lane dashes */
      for (let z = -54; z <= 54; z += 8) {
        polyline(basis, [v3(0, 0.03, z), v3(0, 0.03, z + 4)], [120, 140, 160], 1.2, 0.35);
      }
      for (let x = -54; x <= 54; x += 8) {
        polyline(basis, [v3(x, 0.03, 0), v3(x + 4, 0.03, 0)], [120, 140, 160], 1.2, 0.25);
      }

      /* 3D faces, depth sorted */
      const faces = [];
      collectFaces(basis, faces);
      faces.sort((a, b) => b.z - a.z);
      faces.forEach((f) => {
        ctx.beginPath();
        f.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
        ctx.closePath();
        if (f.glow) { ctx.shadowColor = f.fill; ctx.shadowBlur = f.glow; }
        ctx.fillStyle = f.fill;
        ctx.fill();
        ctx.shadowBlur = 0;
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
