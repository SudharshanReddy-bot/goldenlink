/* GoldenLink tests — in-memory mock of Supabase PostgREST + Auth.
   Loaded by the test pages AFTER util.js/data.js/config.js override and
   BEFORE backend.js. window.fetch is replaced entirely; no network calls
   ever leave the page. Set __mock.fail = true to simulate being offline. */
(function () {
  'use strict';
  const GL = window.GL;
  let seq = 100;
  const nowIso = () => new Date().toISOString();
  const uuid = () => '00000000-0000-4000-8000-' + String(++seq).padStart(12, '0');

  const hospitalRow = (h) => ({
    id: h.id, name: h.name, short_name: h.shortName, area: h.area,
    x: h.x, y: h.y, lat: h.lat || null, lng: h.lng || null,
    trauma: h.trauma, level: h.level, level_short: h.levelShort,
    bays: h.bays, bays_free: h.baysFree, teams: h.teams, team: h.team,
    avg_accept: h.avgAccept, phone: h.phone, blood_bank: h.bloodBank,
    capacity: h.capacity, colour: h.colour, active: true, sort_order: 10
  });

  const db = {
    hospitals: GL.data.hospitals.map(hospitalRow),
    incidents: [],
    drill_logs: [],
    cost_settings: [{ id: 'pilot', vehicles: 100, sensors: false, updated_at: nowIso() }],
    medical_profiles: []
  };

  const calls = [];
  const mock = {
    db,
    calls,
    fail: false,
    resetCounts() { calls.length = 0; },
    count(method, table) {
      return calls.filter((c) => c.method === method && c.table === table).length;
    }
  };
  window.__mock = mock;

  const respond = (data, status = 200) => {
    if (status === 204) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' }
    });
  };

  const eqValue = (url, key) => {
    const raw = url.searchParams.get(key);
    if (!raw) return null;
    return raw.startsWith('eq.') ? raw.slice(3) : raw;
  };

  window.fetch = async (input, opts = {}) => {
    const url = new URL(String(input));
    const method = (opts.method || 'GET').toUpperCase();
    calls.push({ method, path: url.pathname, table: url.pathname.split('/').pop(), url: url.toString() });
    if (mock.fail) throw new TypeError('Failed to fetch');

    let body = null;
    if (opts.body) { try { body = JSON.parse(opts.body); } catch (e) { body = opts.body; } }
    const parts = url.pathname.split('/').filter(Boolean); // ['rest','v1',table] or ['auth','v1',...]
    const table = parts[2];

    /* ---- Auth ------------------------------------------------------- */
    if (parts[0] === 'auth') {
      if (url.pathname.endsWith('/logout')) return respond(null, 204);
      if (body && body.password === 'wrong-password') {
        return respond({ error_description: 'Invalid login credentials' }, 400);
      }
      return respond({
        access_token: 'mock-access-token',
        refresh_token: 'mock-refresh-token',
        expires_in: 3600,
        user: { id: 'user-1', email: (body && body.email) || 'demo@test.dev' }
      });
    }

    /* ---- REST -------------------------------------------------------- */
    if (table === 'hospitals' && method === 'GET') return respond(db.hospitals);

    if (table === 'incidents') {
      if (method === 'POST') {
        const row = Object.assign({}, body, {
          id: uuid(), public_ref: 'GL-TEST' + seq,
          created_at: nowIso(), updated_at: nowIso()
        });
        db.incidents.push(row);
        return respond([row], 201);
      }
      if (method === 'PATCH') {
        const id = eqValue(url, 'id');
        const row = db.incidents.find((r) => r.id === id);
        if (!row) return respond({ message: 'not found' }, 404);
        Object.assign(row, body, { updated_at: nowIso() });
        return respond([row]);
      }
      if (method === 'GET') {
        let rows = db.incidents.slice();
        const statusRaw = url.searchParams.get('status') || '';
        if (statusRaw.startsWith('in.')) {
          const allowed = statusRaw.slice(4, -1).split(',').map((s) => s.trim());
          rows = rows.filter((r) => allowed.includes(r.status));
        }
        const hospital = eqValue(url, 'hospital_id');
        if (hospital) rows = rows.filter((r) => r.hospital_id === hospital);
        rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
        return respond(rows.slice(0, 10));
      }
    }

    if (table === 'drill_logs') {
      if (method === 'POST') {
        const row = Object.assign({}, body, { id: uuid(), created_at: nowIso() });
        db.drill_logs.push(row);
        return respond([row], 201);
      }
      if (method === 'PATCH') {
        const id = eqValue(url, 'id');
        const row = db.drill_logs.find((r) => r.id === id);
        if (!row) return respond({ message: 'not found' }, 404);
        Object.assign(row, body);
        return respond([row]);
      }
      if (method === 'GET') {
        const rows = db.drill_logs.slice()
          .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
        return respond(rows.slice(0, 40));
      }
      if (method === 'DELETE') {
        db.drill_logs = db.drill_logs.filter((r) => !(r.meta && r.meta.is_drill === true));
        return respond(null, 204);
      }
    }

    if (table === 'cost_settings') {
      if (method === 'GET') return respond(db.cost_settings.slice(0, 1));
      if (method === 'POST') {
        const existing = db.cost_settings.find((r) => r.id === body.id);
        if (existing) Object.assign(existing, body, { updated_at: nowIso() });
        else db.cost_settings.push(Object.assign({}, body, { updated_at: nowIso() }));
        return respond([db.cost_settings[0]], 201);
      }
    }

    if (table === 'medical_profiles') {
      if (method === 'GET') {
        const owner = eqValue(url, 'owner_id');
        let rows = db.medical_profiles.slice();
        if (owner) rows = rows.filter((r) => r.owner_id === owner);
        return respond(rows);
      }
      if (method === 'POST') {
        const row = Object.assign({}, body, {
          id: uuid(), public_ref: 'GL-PROF' + seq, created_at: nowIso(), updated_at: nowIso()
        });
        db.medical_profiles.push(row);
        return respond([row], 201);
      }
      if (method === 'PATCH') {
        const id = eqValue(url, 'id');
        const row = db.medical_profiles.find((r) => r.id === id);
        if (!row) return respond({ message: 'not found' }, 404);
        Object.assign(row, body, { updated_at: nowIso() });
        return respond([row]);
      }
    }

    return respond({ message: 'mock: unhandled ' + method + ' ' + table }, 404);
  };
})();
