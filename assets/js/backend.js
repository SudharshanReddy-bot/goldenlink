/* Setu — backend adapter (Phases 1–6)
   -------------------------------------------------------------------------
   Local-first by default: with no Supabase URL/anon key in config.js the app
   behaves exactly like the original static prototype (everything in
   localStorage). When configured, this adapter talks to Supabase PostgREST
   and Auth directly — no build step, no extra dependency:

     Phase 1  hospitals directory (read)
     Phase 2  incidents created when an alert is sent (Live Demo)
     Phase 3  hospital accept / pass updates the incident row
     Phase 4  accepted -> en_route -> arrived, mirrored to drill_logs
     Phase 5  medical profile sync (signed-in + consent only, owner RLS)
     Phase 6  drill_logs + cost_settings for Impact & Evidence

   Every write is fire-and-forget from the store's point of view: the demo
   never blocks on the network. Failures land in a localStorage outbox
   (gl.outbox.v1) and flush when connectivity returns. Polling (4s) pulls
   incidents/drills created by other tabs or devices and hydrates them into
   the same scenario engine the local demo uses.

   The anon key is public by design; Row Level Security in supabase/
   decides what it may touch. Never put a service_role key in a browser.
   ------------------------------------------------------------------------- */
(function (GL) {
  'use strict';

  const U = GL.util;
  const rawConfig = window.GL_CONFIG || {};
  const cfg = Object.assign({
    mode: 'auto',
    supabaseUrl: '',
    supabaseAnonKey: '',
    timeoutMs: 8000
  }, rawConfig);

  const baseUrl = String(cfg.supabaseUrl || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/rest\/v1$/i, '');
  const anonKey = String(cfg.supabaseAnonKey || '').trim();
  const configured = Boolean(baseUrl && anonKey);
  const wantsSupabase = cfg.mode === 'supabase' ||
    (cfg.mode !== 'local' && configured);
  const mode = wantsSupabase ? 'supabase' : 'local';

  const AUTH_KEY = 'gl.auth.v1';
  const OUTBOX_KEY = 'gl.outbox.v1';
  const POLL_MS = 4000;

  const status = {
    mode,
    configured,
    state: mode === 'supabase' ? 'checking' : 'local',
    connected: false,
    hospitals: 0,
    incidents: 0,
    drills: 0,
    queued: 0,
    source: 'Built-in sample hospitals',
    projectHost: baseUrl ? baseUrl.replace(/^https?:\/\//i, '').split('/')[0] : null,
    lastError: null,
    lastCheck: null,
    lastSync: null,
    userEmail: null,
    profileSyncedAt: null
  };

  let hasLiveData = false;
  let initPromise = null;
  let pollTimer = null;
  let flushing = false;
  let enRouteTimer = null;

  /* ---- Session (Supabase Auth) -------------------------------------- */
  let session = null;
  try { session = U.storage.get(AUTH_KEY, null); } catch (e) { session = null; }
  if (session && session.user) status.userEmail = session.user.email || null;

  const saveSession = (next) => {
    session = next;
    status.userEmail = next && next.user ? (next.user.email || null) : null;
    try {
      if (next) U.storage.set(AUTH_KEY, next);
      else U.storage.remove(AUTH_KEY);
    } catch (e) {}
  };

  /* ---- Small helpers ----------------------------------------------- */
  const cleanError = (err) => {
    let message = err && err.message ? err.message : String(err || 'Unknown error');
    message = message
      .replace(/(apikey|authorization)=[^&\s]+/gi, '$1=[hidden]')
      .replace(/\bBearer\s+[A-Za-z0-9_-]+/gi, 'Bearer [hidden]')
      .replace(/\s+/g, ' ')
      .trim();
    if (/aborted|abort/i.test(message)) {
      message = 'The backend did not answer within ' + Math.round(Number(cfg.timeoutMs) / 1000) + ' seconds.';
    }
    return message.slice(0, 240);
  };

  const num = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };

  const str = (value, fallback = '') => {
    if (value == null || value === '') return fallback;
    return String(value);
  };

  const intOrNull = (value) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n) : null;
  };

  const clip = (value, max) => {
    const s = value == null ? '' : String(value);
    return s.length > max ? s.slice(0, max) : s;
  };

  const escPath = (value) => encodeURIComponent(String(value));

  const notify = () => {
    status.queued = outbox.length;
    if (GL.ui && typeof GL.ui.refreshBackendStatus === 'function') {
      try { GL.ui.refreshBackendStatus(); } catch (e) {}
    }
  };

  const inFlight = new Set();
  const track = (promise) => {
    if (!promise || typeof promise.then !== 'function') return promise;
    inFlight.add(promise);
    const done = () => inFlight.delete(promise);
    promise.then(done, done);
    return promise;
  };

  const idle = async () => {
    // Settle everything currently in flight (used by tests + sync buttons).
    for (let round = 0; round < 10 && inFlight.size; round++) {
      await Promise.allSettled(Array.from(inFlight));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  };

  /* ---- Generic REST ------------------------------------------------- */
  const request = async (method, path, body, options = {}) => {
    if (mode !== 'supabase') throw new Error('The app is running in local demo mode.');
    if (!configured) {
      throw new Error('Supabase URL and anon key are missing in assets/js/config.js.');
    }
    if (typeof fetch !== 'function') {
      throw new Error('This browser cannot reach the backend. Open the app in Chrome or Edge.');
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller
      ? window.setTimeout(() => controller.abort(), Math.max(1500, Number(cfg.timeoutMs) || 8000))
      : null;
    const token = options.anon ? anonKey
      : (session && session.access_token ? session.access_token : anonKey);
    const headers = {
      apikey: anonKey,
      Authorization: 'Bearer ' + token,
      Accept: 'application/json'
    };
    if (body !== undefined && body !== null) headers['Content-Type'] = 'application/json';
    if (options.prefer) headers.Prefer = options.prefer;
    else if (body !== undefined && body !== null && options.returning !== false) {
      headers.Prefer = 'return=representation';
    }

    let response;
    try {
      response = await fetch(baseUrl + '/rest/v1/' + path, {
        method,
        headers,
        body: body === undefined || body === null ? undefined : JSON.stringify(body),
        signal: controller ? controller.signal : undefined,
        cache: 'no-store'
      });
    } finally {
      if (timer) window.clearTimeout(timer);
    }

    if (!response.ok) {
      let detail = '';
      try {
        const text = (await response.text()).slice(0, 300);
        try {
          const parsed = JSON.parse(text);
          detail = parsed.message || parsed.error_description || parsed.error || text;
        } catch (e) { detail = text; }
      } catch (e) {}
      const err = new Error('Supabase HTTP ' + response.status + (detail ? ' · ' + cleanError(new Error(detail)) : ''));
      err.status = response.status;
      throw err;
    }
    if (response.status === 204) return null;
    const text = await response.text();
    if (!text) return null;
    try { return JSON.parse(text); } catch (e) { return text; }
  };

  const authRequest = async (path, body) => {
    // Auth endpoints live outside /rest/v1 and always use the anon key.
    if (!configured) throw new Error('Supabase URL and anon key are missing in assets/js/config.js.');
    if (typeof fetch !== 'function') throw new Error('This browser cannot reach the backend.');
    let response;
    try {
      response = await fetch(baseUrl + '/auth/v1/' + path, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: 'Bearer ' + anonKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body || {})
      });
    } catch (err) {
      throw new Error(cleanError(err) === String(err && err.message) ? 'Network error while contacting sign-in.' : cleanError(err));
    }
    let data = null;
    try { data = await response.json(); } catch (e) {}
    if (!response.ok) {
      const message = (data && (data.error_description || data.msg || data.message || data.error))
        || ('Sign-in failed (HTTP ' + response.status + ').');
      const err = new Error(message);
      err.status = response.status;
      throw err;
    }
    return data;
  };

  const applyAuthPayload = (data) => {
    if (!data || !data.access_token) return null;
    const next = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || null,
      expires_at: data.expires_in ? Math.floor(Date.now() / 1000) + Number(data.expires_in) : null,
      user: data.user ? { id: data.user.id, email: data.user.email } : null
    };
    saveSession(next);
    status.profileSyncedAt = null;
    notify();
    return next;
  };

  const ensureSession = async () => {
    if (!session) return null;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!session.expires_at || session.expires_at > nowSec + 60) return session;
    if (!session.refresh_token) { saveSession(null); return null; }
    try {
      const data = await authRequest('token?grant_type=refresh_token', {
        refresh_token: session.refresh_token
      });
      return applyAuthPayload(data) || session;
    } catch (e) {
      saveSession(null);
      return null;
    }
  };

  const signIn = async (email, password) => {
    const data = await authRequest('token?grant_type=password', { email, password });
    const next = applyAuthPayload(data);
    if (!next) throw new Error('Sign-in did not return a session. Check the email and password.');
    return { user: next.user };
  };

  const signUp = async (email, password) => {
    const data = await authRequest('signup', { email, password });
    const next = applyAuthPayload(data);
    if (!next) {
      throw new Error('Account created. If email confirmation is enabled, confirm your inbox mail, then sign in.');
    }
    return { user: next.user };
  };

  const signOut = async () => {
    if (session && session.access_token) {
      try {
        await fetch(baseUrl + '/auth/v1/logout', {
          method: 'POST',
          headers: {
            apikey: anonKey,
            Authorization: 'Bearer ' + session.access_token
          }
        });
      } catch (e) {}
    }
    saveSession(null);
    myProfileRowId = null;
    notify();
  };

  /* ---- Offline outbox ---------------------------------------------- */
  let outbox = [];
  try {
    const stored = U.storage.get(OUTBOX_KEY, null);
    if (Array.isArray(stored)) outbox = stored;
  } catch (e) { outbox = []; }

  const persistOutbox = () => {
    status.queued = outbox.length;
    try { U.storage.set(OUTBOX_KEY, outbox); } catch (e) {}
  };
  persistOutbox();

  const enqueueOutbox = (kind, data) => {
    const entry = Object.assign({
      key: U.uid('outbox'),
      kind,
      attempts: 0,
      createdAt: Date.now(),
      nextTryAt: Date.now() + 1500
    }, data || {});
    outbox.push(entry);
    if (outbox.length > 50) outbox.splice(0, outbox.length - 50);
    persistOutbox();
    notify();
    return entry;
  };

  const outboxHas = (kind, localRef) => outbox.some((e) => e.kind === kind && e.localRef === localRef);

  /* ---- Incident / drill registries --------------------------------- */
  const incidentsByRef = new Map();   // localRef -> {id, public_ref}
  const refById = new Map();          // remote id -> localRef
  const drillsByClient = new Map();   // drill client_ref -> remote id
  const drillMeta = new Map();        // drill client_ref -> meta object
  const timelines = new Map();        // localRef -> [{status, at, ...}]
  const chains = new Map();           // localRef -> promise chain
  const createsInFlight = new Set();
  let myProfileRowId = null;

  const registerIncident = (localRef, row) => {
    if (!localRef || !row || !row.id) return;
    incidentsByRef.set(localRef, { id: row.id, public_ref: row.public_ref || null });
    refById.set(row.id, localRef);
    if (Array.isArray(row.timeline)) timelines.set(localRef, row.timeline.slice());
    const sc = GL.store && GL.store.state ? GL.store.state.scenario : null;
    if (sc && sc.incidentLocalRef === localRef) {
      sc.incidentId = row.id;
      if (row.public_ref) sc.incidentRef = row.public_ref;
    }
  };

  const timelineFor = (localRef) => {
    if (!timelines.has(localRef)) timelines.set(localRef, []);
    return timelines.get(localRef);
  };

  const chain = (localRef, fn) => {
    const key = localRef || 'shared';
    const prev = chains.get(key) || Promise.resolve();
    const run = prev.then(fn, fn);
    chains.set(key, run.then(() => {}, () => {}));
    return track(run);
  };

  const scenario = () => (GL.store && GL.store.state ? GL.store.state.scenario : null);

  /* Incident rows are readable with the public anon key, so they must never
     carry real medical details. Identity fields become drill placeholders;
     only counts, triage levels and a coarse location go through. */
  const DRILL_NOTES = 'Drill · sample details only';
  const roundCoord = (value) => Math.round(Number(value) * 100) / 100; // ~1 km

  const buildIncidentPayload = () => {
    const sc = scenario();
    if (!sc) return null;
    const spot = GL.store.spotFor(sc.spot);
    const level = GL.store.highestLevel ? GL.store.highestLevel() : '';
    const source = ['sensor', 'bystander', 'manual', 'profile'].includes(sc.trigger)
      ? sc.trigger : 'manual';
    timelineFor(sc.incidentLocalRef);
    return {
      source,
      status: 'awaiting',
      severity: level || null,
      location: {
        client_ref: sc.incidentLocalRef,
        spot_id: sc.spot,
        spot: { name: spot.name, detail: spot.detail, context: spot.context, x: spot.x, y: spot.y },
        position: sc.location ? {
          lat: roundCoord(sc.location.lat),
          lng: roundCoord(sc.location.lng),
          accuracy: null,
          at: sc.location.at || null
        } : null,
        passengers: GL.store.checkedPassengers().map((p, i) => ({
          name: 'Drill patient ' + (i + 1),
          bloodGroup: 'Unknown',
          notes: DRILL_NOTES,
          triage: p.triage || ''
        })),
        bystander: sc.bystander ? {
          victims: Math.max(1, Math.min(4, Number(sc.bystander.victims) || 1)),
          signs: {
            unconscious: Boolean(sc.bystander.signs && sc.bystander.signs.unconscious),
            bleeding: Boolean(sc.bystander.signs && sc.bystander.signs.bleeding),
            breathing: Boolean(sc.bystander.signs && sc.bystander.signs.breathing),
            trapped: Boolean(sc.bystander.signs && sc.bystander.signs.trapped)
          },
          noSigns: Boolean(sc.bystander.noSigns),
          ageGroup: clip(sc.bystander.ageGroup || 'Adult', 20)
        } : null,
        timings: { crash_to_alert: sc.crashToAlert }
      },
      place: clip(spot.name, 200),
      hospital_id: sc.activeHospital,
      profile_id: myProfileRowId || null,
      patient_name: 'Drill patient',
      patient_age: null,
      blood_group: null,
      notes: DRILL_NOTES,
      is_drill: true,
      timeline: timelineFor(sc.incidentLocalRef).slice()
    };
  };

  const createIncidentOp = (localRef) => chain(localRef, async () => {
    const payload = buildIncidentPayload();
    if (!payload) return null;
    try {
      const rows = await request('POST', 'incidents', payload);
      const row = Array.isArray(rows) ? rows[0] : rows;
      registerIncident(localRef, row);
      status.incidents += 1;
      status.lastSync = Date.now();
      notify();
      return row;
    } catch (err) {
      console.warn('Setu: incident create failed, queued for retry.', cleanError(err));
      enqueueOutbox('incident_create', { localRef, payload });
      return null;
    }
  });

  const patchIncident = async (localRef, patch) => {
    const known = incidentsByRef.get(localRef);
    if (!known) return null;
    const rows = await request('PATCH', 'incidents?id=eq.' + escPath(known.id), patch);
    return Array.isArray(rows) ? rows[0] : rows;
  };

  const updateIncidentOp = (localRef, buildPatch) => chain(localRef, async () => {
    const patch = typeof buildPatch === 'function' ? buildPatch() : buildPatch;
    if (!patch || !Object.keys(patch).length) return null;
    if (!incidentsByRef.has(localRef)) {
      enqueueOutbox('incident_update', { localRef, payload: { patch } });
      return null;
    }
    try {
      const row = await patchIncident(localRef, patch);
      status.lastSync = Date.now();
      return row;
    } catch (err) {
      console.warn('Setu: incident update failed, queued for retry.', cleanError(err));
      enqueueOutbox('incident_update', { localRef, payload: { patch } });
      return null;
    }
  });

  const appendTimeline = (localRef, entry) => {
    const list = timelineFor(localRef);
    list.push(entry);
    return list.slice();
  };

  /* Called by the store whenever a hospital becomes the active one. */
  const syncEnterHospital = () => {
    if (mode !== 'supabase') return Promise.resolve(null);
    const sc = scenario();
    if (!sc || !sc.incidentLocalRef || !sc.activeHospital) return Promise.resolve(null);
    const localRef = sc.incidentLocalRef;
    const needsCreate = !incidentsByRef.has(localRef) &&
      !createsInFlight.has(localRef) && !outboxHas('incident_create', localRef);
    if (needsCreate) {
      createsInFlight.add(localRef);
      const promise = createIncidentOp(localRef);
      const clear = () => createsInFlight.delete(localRef);
      promise.then(clear, clear);
      // Timeline entry is appended by the status patcher below via chain order:
      return track(promise.then(() => updateIncidentOp(localRef, () => ({
        status: 'awaiting',
        hospital_id: sc.activeHospital,
        severity: (GL.store.highestLevel && GL.store.highestLevel()) || null,
        timeline: appendTimeline(localRef, {
          status: 'awaiting', at: new Date().toISOString(), hospital_id: sc.activeHospital
        })
      }))));
    }
    return updateIncidentOp(localRef, () => ({
      status: 'awaiting',
      hospital_id: sc.activeHospital,
      timeline: appendTimeline(localRef, {
        status: 'awaiting', at: new Date().toISOString(), hospital_id: sc.activeHospital
      })
    }));
  };

  const statusForPhase = (phase) => ({
    awaiting: 'awaiting', accepted: 'accepted', arrived: 'arrived',
    failed: 'failed', cancelled: 'cancelled'
  }[phase] || null);

  const syncIncidentStatus = (explicitStatus) => {
    if (mode !== 'supabase') return Promise.resolve(null);
    const sc = scenario();
    if (!sc || !sc.incidentLocalRef) return Promise.resolve(null);
    if (!incidentsByRef.has(sc.incidentLocalRef) && !outboxHas('incident_create', sc.incidentLocalRef)) {
      return Promise.resolve(null); // nothing was ever sent (e.g. cancelled in window)
    }
    const target = explicitStatus || statusForPhase(sc.phase);
    if (!target) return Promise.resolve(null);
    const localRef = sc.incidentLocalRef;
    const promise = updateIncidentOp(localRef, () => {
      const patch = {
        status: target,
        timeline: appendTimeline(localRef, {
          status: target, at: new Date().toISOString(), hospital_id: sc.activeHospital || undefined
        })
      };
      if (sc.activeHospital) patch.hospital_id = sc.activeHospital;
      const level = GL.store.highestLevel ? GL.store.highestLevel() : '';
      if (level) patch.severity = level;
      return patch;
    });

    if (target === 'accepted') {
      if (enRouteTimer) window.clearTimeout(enRouteTimer);
      enRouteTimer = window.setTimeout(() => {
        const current = scenario();
        if (!current || current.incidentLocalRef !== localRef || current.phase !== 'accepted') return;
        if (!incidentsByRef.has(localRef) && !outboxHas('incident_create', localRef)) return;
        updateIncidentOp(localRef, () => ({
          status: 'en_route',
          timeline: appendTimeline(localRef, { status: 'en_route', at: new Date().toISOString() })
        }));
      }, 4000);
    }
    return promise;
  };

  const syncIncidentSeverity = () => {
    if (mode !== 'supabase') return Promise.resolve(null);
    const sc = scenario();
    if (!sc || !sc.incidentLocalRef) return Promise.resolve(null);
    const level = GL.store.highestLevel ? GL.store.highestLevel() : '';
    if (!level) return Promise.resolve(null);
    return updateIncidentOp(sc.incidentLocalRef, () => ({ severity: level }));
  };

  /* ---- Drill logs ---------------------------------------------------- */
  const buildDrillPayload = (drill) => ({
    incident_id: (drill && incidentsByRef.get(
      (scenario() && scenario().incidentLocalRef) || ''
    ) || {}).id || null,
    hospital_id: drill.hospital || 'city',
    client_ref: drill.id,
    trigger: clip(drill.trigger, 120),
    spot: drill.spot || null,
    crash_to_alert: drill.crashToAlert == null ? null : Number(drill.crashToAlert),
    alert_to_accept: drill.alertToAccept == null ? null : Number(drill.alertToAccept),
    passengers: intOrNull(drill.passengers),
    level: ['RED', 'AMBER', 'GREEN'].includes(drill.level) ? drill.level : null,
    outcome: 'accepted',
    meta: {
      is_drill: true,
      sample: false,
      arrived: false,
      method: drill.method || 'app',
      conditions: drill.conditions || 'sandbox',
      triggered_at: drill.triggeredAt || null,
      received_at: drill.receivedAt || null,
      accepted_at: drill.acceptedAt || null,
      location: drill.location ? { lat: roundCoord(drill.location.lat), lng: roundCoord(drill.location.lng) } : null
    }
  });

  const syncDrillCreated = () => {
    if (mode !== 'supabase') return Promise.resolve(null);
    const state = GL.store.state;
    const drill = state.drills.find((d) => !d.sample);
    if (!drill) return Promise.resolve(null);
    const sc = state.scenario;
    const localRef = sc.incidentLocalRef || 'drill:' + drill.id;
    drillMeta.set(drill.id, { is_drill: true, sample: false, arrived: false });
    return chain(localRef, async () => {
      const payload = buildDrillPayload(drill);
      try {
        const rows = await request('POST', 'drill_logs', payload);
        const row = Array.isArray(rows) ? rows[0] : rows;
        if (row && row.id) drillsByClient.set(drill.id, row.id);
        status.drills += 1;
        status.lastSync = Date.now();
        return row;
      } catch (err) {
        console.warn('Setu: drill create failed, queued for retry.', cleanError(err));
        enqueueOutbox('drill_create', { localRef, clientRef: drill.id, payload });
        return null;
      }
    });
  };

  const syncDrillArrived = () => {
    if (mode !== 'supabase') return Promise.resolve(null);
    const state = GL.store.state;
    const drill = state.drills.find((d) => d.id === state.scenario.savedDrillId) || state.drills.find((d) => !d.sample);
    if (!drill) return Promise.resolve(null);
    const meta = Object.assign({}, drillMeta.get(drill.id) || { is_drill: true, sample: false }, {
      arrived: true, arrived_at: new Date().toISOString()
    });
    drillMeta.set(drill.id, meta);
    const localRef = state.scenario.incidentLocalRef || 'drill:' + drill.id;
    return chain(localRef, async () => {
      const remoteId = drillsByClient.get(drill.id);
      if (!remoteId) {
        enqueueOutbox('drill_update', { localRef, clientRef: drill.id, payload: { meta } });
        return null;
      }
      try {
        return await request('PATCH', 'drill_logs?id=eq.' + escPath(remoteId), { meta });
      } catch (err) {
        enqueueOutbox('drill_update', { localRef, clientRef: drill.id, payload: { meta } });
        return null;
      }
    });
  };

  const mapDrillRow = (row) => {
    if (!row) return null;
    const meta = row.meta && typeof row.meta === 'object' ? row.meta : {};
    return {
      id: row.client_ref || ('remote-' + row.id),
      remoteId: row.id,
      sample: meta.sample === true,
      at: row.created_at ? Date.parse(row.created_at) : Date.now(),
      hospital: row.hospital_id || 'city',
      trigger: row.trigger || 'Demo run',
      spot: row.spot || 'west',
      location: meta.location && Number.isFinite(Number(meta.location.lat)) && Number.isFinite(Number(meta.location.lng))
        ? { lat: Number(meta.location.lat), lng: Number(meta.location.lng) }
        : null,
      crashToAlert: row.crash_to_alert == null ? null : Number(row.crash_to_alert),
      alertToAccept: row.alert_to_accept == null ? null : Number(row.alert_to_accept),
      passengers: row.passengers == null ? 0 : Number(row.passengers),
      level: row.level || 'AMBER',
      method: meta.method || 'app',
      conditions: meta.conditions || 'sandbox',
      triggeredAt: meta.triggered_at ? Date.parse(meta.triggered_at) : null,
      receivedAt: meta.received_at ? Date.parse(meta.received_at) : null,
      acceptedAt: meta.accepted_at ? Date.parse(meta.accepted_at) : null
    };
  };

  const fetchDrills = async () => {
    if (mode !== 'supabase') return { ok: true, changed: false };
    try {
      const rows = await request('GET',
        'drill_logs?select=id,incident_id,hospital_id,client_ref,created_at,trigger,spot,crash_to_alert,alert_to_accept,passengers,level,meta' +
        '&order=created_at.desc&limit=40');
      if (!Array.isArray(rows)) return { ok: false, changed: false };
      rows.forEach((row) => {
        if (row.client_ref && row.id) {
          drillsByClient.set(row.client_ref, row.id);
          drillMeta.set(row.client_ref, row.meta || { is_drill: true, sample: false });
        }
      });
      const mapped = rows.map(mapDrillRow).filter(Boolean);
      status.drills = rows.length;
      status.lastSync = Date.now();
      let changed = false;
      if (GL.store && typeof GL.store.mergeRemoteDrills === 'function') {
        changed = GL.store.mergeRemoteDrills(mapped) === true;
      }
      if (changed && typeof GL.requestRender === 'function') GL.requestRender();
      return { ok: true, changed };
    } catch (err) {
      console.warn('Setu: drill fetch failed.', cleanError(err));
      return { ok: false, changed: false, error: cleanError(err) };
    }
  };

  const clearRemoteDrills = () => {
    if (mode !== 'supabase') return Promise.resolve(null);
    return track(request('DELETE', 'drill_logs?meta->>is_drill=eq.true', null, { returning: false })
      .then(() => { status.drills = 0; return null; })
      .catch((err) => { console.warn('Setu: remote drill clear failed.', cleanError(err)); return null; }));
  };

  /* ---- Cost settings ------------------------------------------------- */
  let costTimer = null;
  const isSignedIn = () => Boolean(session && session.user);
  const syncCostNow = async () => {
    if (mode !== 'supabase' || !GL.store || !GL.store.state) return null;
    // Anon may only read the pilot row; without a signed-in user the change
    // stays local (localStorage), exactly like local mode.
    if (!isSignedIn()) return { skipped: 'not-signed-in' };
    const cost = GL.store.state.cost || {};
    const body = {
      id: 'pilot',
      vehicles: Math.min(10000, Math.max(1, Math.round(Number(cost.vehicles) || 100))),
      sensors: Boolean(cost.sensors)
    };
    try {
      const rows = await request('POST', 'cost_settings?on_conflict=id', body, {
        prefer: 'resolution=merge-duplicates,return=representation'
      });
      status.lastSync = Date.now();
      return rows;
    } catch (err) {
      console.warn('Setu: cost sync failed, queued for retry.', cleanError(err));
      enqueueOutbox('cost_upsert', { payload: body });
      return null;
    }
  };

  const syncCostSoon = () => {
    if (mode !== 'supabase') return;
    if (costTimer) window.clearTimeout(costTimer);
    costTimer = window.setTimeout(() => { costTimer = null; track(syncCostNow()); }, 700);
  };

  const fetchCostSettings = async () => {
    if (mode !== 'supabase') return { ok: true, changed: false };
    try {
      const rows = await request('GET', 'cost_settings?select=vehicles,sensors&id=eq.pilot&limit=1');
      const row = Array.isArray(rows) ? rows[0] : null;
      if (!row) return { ok: true, changed: false };
      let changed = false;
      if (GL.store && typeof GL.store.applyRemoteCost === 'function') {
        changed = GL.store.applyRemoteCost({
          vehicles: Number(row.vehicles) || 100,
          sensors: Boolean(row.sensors)
        }) === true;
      }
      return { ok: true, changed };
    } catch (err) {
      return { ok: false, changed: false, error: cleanError(err) };
    }
  };

  /* ---- Medical profiles (Phase 5) ------------------------------------ */
  let profileTimer = null;

  const profilePayload = (profile, ownerId) => ({
    owner_id: ownerId,
    name: clip(profile.name, 120),
    age: intOrNull(profile.age),
    sex: profile.sex || null,
    blood_group: profile.bloodGroup || null,
    phone: clip(profile.phone, 40) || null,
    allergies: clip(profile.allergies, 300) || null,
    medications: clip(profile.medications, 300) || null,
    conditions: clip(profile.conditions, 300) || null,
    notes: clip(profile.notes, 600) || null,
    contacts: (profile.contacts || []).slice(0, 3).map((c) => ({
      name: clip(c.name, 80), relation: clip(c.relation, 60), phone: clip(c.phone, 40)
    })),
    consent: Boolean(profile.consent),
    share_bystander: Boolean(profile.shareBystander),
    organ_donor: Boolean(profile.organDonor)
  });

  const mapProfileRow = (row) => ({
    id: row.public_ref || undefined,
    name: row.name != null ? row.name : undefined,
    age: row.age == null ? undefined : row.age,
    sex: row.sex != null ? row.sex : undefined,
    bloodGroup: row.blood_group != null ? row.blood_group : undefined,
    phone: row.phone != null ? row.phone : undefined,
    allergies: row.allergies != null ? row.allergies : undefined,
    medications: row.medications != null ? row.medications : undefined,
    conditions: row.conditions != null ? row.conditions : undefined,
    notes: row.notes != null ? row.notes : undefined,
    contacts: Array.isArray(row.contacts) && row.contacts.length ? row.contacts.map((c, i) => ({
      id: c.id || ('c_' + i), name: c.name || '', relation: c.relation || '', phone: c.phone || ''
    })) : undefined,
    consent: Boolean(row.consent),
    shareBystander: Boolean(row.share_bystander),
    organDonor: Boolean(row.organ_donor)
  });

  const syncProfileNow = async () => {
    if (mode !== 'supabase') return { skipped: 'local-mode' };
    const sess = await ensureSession();
    if (!sess || !sess.user) return { skipped: 'not-signed-in' };
    const profile = GL.store && GL.store.state ? GL.store.state.profile : null;
    if (!profile) return { skipped: 'no-profile' };
    if (!profile.consent) return { skipped: 'no-consent' };
    if (!String(profile.name || '').trim()) return { skipped: 'invalid' };
    const payload = profilePayload(profile, sess.user.id);
    try {
      const existing = await request('GET',
        'medical_profiles?select=id&owner_id=eq.' + escPath(sess.user.id) + '&limit=1');
      const existingId = Array.isArray(existing) && existing[0] ? existing[0].id : null;
      let rows;
      if (existingId) {
        rows = await request('PATCH', 'medical_profiles?id=eq.' + escPath(existingId), payload);
      } else {
        rows = await request('POST', 'medical_profiles', payload);
      }
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (row && row.id) myProfileRowId = row.id;
      status.profileSyncedAt = Date.now();
      status.lastSync = Date.now();
      notify();
      return { ok: true, id: myProfileRowId };
    } catch (err) {
      console.warn('Setu: profile sync failed, queued for retry.', cleanError(err));
      enqueueOutbox('profile_upsert', { payload });
      return { skipped: 'queued', error: cleanError(err) };
    }
  };

  const syncProfileSoon = () => {
    if (mode !== 'supabase') return;
    if (profileTimer) window.clearTimeout(profileTimer);
    profileTimer = window.setTimeout(() => { profileTimer = null; track(syncProfileNow()); }, 700);
  };

  const fetchMyProfile = async () => {
    if (mode !== 'supabase') return { ok: false, skipped: 'local-mode' };
    const sess = await ensureSession();
    if (!sess || !sess.user) return { ok: false, skipped: 'not-signed-in' };
    try {
      const rows = await request('GET',
        'medical_profiles?select=id,public_ref,name,age,sex,blood_group,phone,allergies,medications,conditions,notes,contacts,consent,share_bystander,organ_donor' +
        '&owner_id=eq.' + escPath(sess.user.id) + '&limit=1');
      const row = Array.isArray(rows) ? rows[0] : null;
      if (!row) return { ok: true, found: false };
      myProfileRowId = row.id;
      status.profileSyncedAt = Date.now();
      if (GL.store && typeof GL.store.applyRemoteProfile === 'function') {
        GL.store.applyRemoteProfile(mapProfileRow(row));
      }
      return { ok: true, found: true };
    } catch (err) {
      return { ok: false, skipped: 'error', error: cleanError(err) };
    }
  };

  /* ---- Outbox execution ---------------------------------------------- */
  const executeOutboxEntry = async (entry) => {
    if (entry.kind === 'incident_create') {
      const rows = await request('POST', 'incidents', entry.payload);
      registerIncident(entry.localRef, Array.isArray(rows) ? rows[0] : rows);
      return;
    }
    if (entry.kind === 'incident_update') {
      const known = incidentsByRef.get(entry.localRef);
      if (!known) throw new Error('incident not created yet');
      await patchIncident(entry.localRef, entry.payload.patch);
      return;
    }
    if (entry.kind === 'drill_create') {
      const rows = await request('POST', 'drill_logs', entry.payload);
      const row = Array.isArray(rows) ? rows[0] : rows;
      if (row && row.id && entry.clientRef) drillsByClient.set(entry.clientRef, row.id);
      return;
    }
    if (entry.kind === 'drill_update') {
      const remoteId = entry.clientRef ? drillsByClient.get(entry.clientRef) : null;
      if (!remoteId) throw new Error('drill not created yet');
      await request('PATCH', 'drill_logs?id=eq.' + escPath(remoteId), { meta: entry.payload.meta });
      return;
    }
    if (entry.kind === 'cost_upsert') {
      await request('POST', 'cost_settings?on_conflict=id', entry.payload, {
        prefer: 'resolution=merge-duplicates,return=representation'
      });
      return;
    }
    if (entry.kind === 'profile_upsert') {
      const sess = await ensureSession();
      if (!sess || !sess.user) throw new Error('not signed in');
      const payload = entry.payload;
      const existing = await request('GET',
        'medical_profiles?select=id&owner_id=eq.' + escPath(sess.user.id) + '&limit=1');
      const existingId = Array.isArray(existing) && existing[0] ? existing[0].id : null;
      if (existingId) {
        await request('PATCH', 'medical_profiles?id=eq.' + escPath(existingId), payload);
      } else {
        await request('POST', 'medical_profiles', payload);
      }
      return;
    }
    throw new Error('unknown outbox kind: ' + entry.kind);
  };

  const flushOutbox = async (options = {}) => {
    if (mode !== 'supabase' || flushing) return { flushed: 0 };
    flushing = true;
    let flushed = 0;
    try {
      const now = Date.now();
      const due = outbox.filter((e) => (options.force || !e.nextTryAt || e.nextTryAt <= now) &&
        (e.kind !== 'cost_upsert' || isSignedIn()));
      for (const entry of due) {
        if (!outbox.includes(entry)) continue;
        try {
          await executeOutboxEntry(entry);
          outbox = outbox.filter((e) => e.key !== entry.key);
          flushed++;
          persistOutbox();
        } catch (err) {
          entry.attempts = (entry.attempts || 0) + 1;
          entry.nextTryAt = Date.now() + Math.min(30000, 1500 * Math.pow(2, Math.min(entry.attempts, 4)));
          entry.lastError = cleanError(err);
          if (entry.attempts >= 6) {
            console.warn('Setu: dropping outbox entry after repeated failures.', entry.kind, entry.lastError);
            outbox = outbox.filter((e) => e.key !== entry.key);
          }
          persistOutbox();
        }
      }
    } finally {
      flushing = false;
      notify();
    }
    return { flushed, remaining: outbox.length };
  };

  const flushSyncNow = async () => {
    if (costTimer) { window.clearTimeout(costTimer); costTimer = null; track(syncCostNow()); }
    if (profileTimer) { window.clearTimeout(profileTimer); profileTimer = null; track(syncProfileNow()); }
    await flushOutbox({ force: true });
    await idle();
    return { queued: outbox.length };
  };

  /* ---- Remote incidents -> local scenario ---------------------------- */
  const registerRemoteIncident = (localRef, row) => registerIncident(localRef, row);

  const syncRemoteIncidents = async () => {
    if (mode !== 'supabase') return { ok: true, changed: false };
    const sc = scenario();
    const state = GL.store ? GL.store.state : null;
    try {
      const rows = await request('GET',
        'incidents?select=id,public_ref,created_at,updated_at,source,status,severity,place,hospital_id,profile_id,patient_name,patient_age,blood_group,notes,location,timeline,is_drill' +
        '&status=in.(awaiting,accepted,en_route)&order=created_at.desc&limit=10');
      if (!Array.isArray(rows) || !rows.length) return { ok: true, changed: false };
      status.lastSync = Date.now();
      status.lastCheck = Date.now();

      // 1) Updates to the incident this device is already running.
      if (sc && sc.incidentId) {
        const mine = rows.find((r) => r.id === sc.incidentId);
        if (mine && GL.store && typeof GL.store.applyRemoteStatus === 'function') {
          const changed = GL.store.applyRemoteStatus(mine) === true;
          registerIncident(refById.get(mine.id) || sc.incidentLocalRef, mine);
          if (changed && typeof GL.requestRender === 'function') GL.requestRender();
          return { ok: true, changed };
        }
      }

      // 2) Hydrate a fresh incident when this device is idle.
      if (sc && GL.store && typeof GL.store.hydrateRemoteIncident === 'function' &&
          !GL.store.isBusy()) {
        const preferred =
          rows.find((r) => r.status === 'awaiting' && r.hospital_id === (state && state.hospitalId)) ||
          rows.find((r) => r.status === 'awaiting') ||
          rows[0];
        if (preferred && GL.store.hydrateRemoteIncident(preferred)) {
          if (typeof GL.requestRender === 'function') GL.requestRender();
          return { ok: true, changed: true };
        }
      }
      return { ok: true, changed: false };
    } catch (err) {
      console.warn('Setu: remote incident sync failed.', cleanError(err));
      return { ok: false, changed: false, error: cleanError(err) };
    }
  };

  const pollOnce = async () => {
    if (mode !== 'supabase') return;
    await syncRemoteIncidents();
    await fetchDrills();
    if (outbox.length) await flushOutbox();
  };

  const startPolling = () => {
    if (mode !== 'supabase' || pollTimer) return;
    pollTimer = window.setInterval(() => { track(pollOnce()); }, POLL_MS);
  };

  const stopPolling = () => {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = null;
  };

  /* ---- Hospitals (Phase 1, unchanged behaviour) ----------------------- */
  const bloodBank = (value, fallback) => {
    let parsed = value;
    if (typeof parsed === 'string') {
      try { parsed = JSON.parse(parsed); } catch (e) { parsed = null; }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      parsed = fallback && typeof fallback === 'object' ? fallback : {};
    }
    return parsed;
  };

  const mapHospital = (row) => {
    if (!row || !row.id) return null;
    const base = GL.data.hospitals.find((h) => h.id === row.id) || {};
    const id = String(row.id);
    const name = str(row.name, base.name || id);
    const bays = Math.max(0, Math.round(num(row.bays, base.bays || 0)));
    const baysFree = U.clamp(
      Math.round(num(row.bays_free, base.baysFree || 0)),
      0,
      bays
    );
    return {
      id,
      name,
      shortName: str(row.short_name, base.shortName || name),
      area: str(row.area, base.area || ''),
      x: num(row.x, base.x || 0),
      y: num(row.y, base.y || 0),
      lat: row.lat == null ? (base.lat == null ? null : base.lat) : num(row.lat),
      lng: row.lng == null ? (base.lng == null ? null : base.lng) : num(row.lng),
      trauma: row.trauma == null ? Boolean(base.trauma) : Boolean(row.trauma),
      level: str(row.level, base.level || ''),
      levelShort: str(row.level_short, base.levelShort || ''),
      bays,
      baysFree,
      teams: Math.max(0, Math.round(num(row.teams, base.teams || 0))),
      team: str(row.team, base.team || ''),
      avgAccept: row.avg_accept == null ? (base.avgAccept == null ? null : base.avgAccept) : Math.round(num(row.avg_accept)),
      phone: str(row.phone, base.phone || '—'),
      bloodBank: bloodBank(row.blood_bank, base.bloodBank),
      capacity: str(row.capacity, base.capacity || ''),
      colour: str(row.colour, base.colour || '#f2c14e')
    };
  };

  const syncHospitalOps = (reset) => {
    if (!GL.store || !GL.store.state || !GL.store.state.hospitalOps) return;
    const state = GL.store.state;
    const ops = state.hospitalOps;
    GL.data.hospitals.forEach((hospital) => {
      if (!ops[hospital.id] || reset) {
        ops[hospital.id] = { baysFree: hospital.baysFree || 0 };
      } else {
        ops[hospital.id].baysFree = U.clamp(ops[hospital.id].baysFree || 0, 0, hospital.bays);
      }
    });
    if (!GL.data.hospitals.some((h) => h.id === state.hospitalId)) {
      state.hospitalId = GL.data.hospitals[0] ? GL.data.hospitals[0].id : 'city';
    }
  };

  const applyHospitals = (rows) => {
    const mapped = rows.map(mapHospital).filter(Boolean);
    if (!mapped.length) return false;
    GL.data.hospitals.splice(0, GL.data.hospitals.length, ...mapped);
    syncHospitalOps(!hasLiveData);
    hasLiveData = true;
    return true;
  };

  const refreshHospitals = async () => {
    if (mode === 'local') {
      status.state = 'local';
      status.connected = false;
      status.source = 'Built-in sample hospitals';
      status.hospitals = GL.data.hospitals.length;
      status.lastCheck = Date.now();
      notify();
      return { ok: true, mode: 'local', changed: false, hospitals: status.hospitals };
    }

    status.state = 'checking';
    notify();

    try {
      const rows = await request('GET',
        'hospitals?select=id,name,short_name,area,x,y,lat,lng,trauma,level,level_short,bays,bays_free,teams,team,avg_accept,phone,blood_bank,capacity,colour,sort_order' +
        '&active=eq.true&order=sort_order.asc,id.asc');
      if (!Array.isArray(rows)) throw new Error('Unexpected response from Supabase.');
      if (!rows.length) {
        throw new Error('No active hospitals returned. Run supabase/seed.sql and check the hospitals read policy.');
      }

      const before = GL.data.hospitals.map((h) => [h.id, h.name, h.bays, h.baysFree].join('|')).join(';');
      const applied = applyHospitals(rows);
      if (!applied) throw new Error('The hospital rows were not usable. Check id and name in the hospitals table.');
      const after = GL.data.hospitals.map((h) => [h.id, h.name, h.bays, h.baysFree].join('|')).join(';');

      status.state = 'connected';
      status.connected = true;
      status.hospitals = GL.data.hospitals.length;
      status.source = 'Supabase · hospitals table';
      status.lastError = null;
      status.lastCheck = Date.now();
      notify();
      return { ok: true, mode: 'supabase', changed: before !== after, hospitals: status.hospitals };
    } catch (err) {
      const message = cleanError(err);
      status.lastError = message;
      status.lastCheck = Date.now();
      if (hasLiveData) {
        status.state = 'stale';
        status.connected = false;
        status.source = 'Supabase · last known hospital data';
        console.warn('Setu backend refresh failed; keeping the last hospital data.', message);
      } else {
        status.state = 'offline';
        status.connected = false;
        status.source = 'Built-in sample hospitals (fallback)';
        status.hospitals = GL.data.hospitals.length;
        console.warn('Setu backend unavailable; using built-in demo hospitals.', message);
      }
      notify();
      return { ok: false, mode: 'supabase', changed: false, error: message };
    }
  };

  const init = (options = {}) => {
    if (initPromise && !options.force) return initPromise;
    initPromise = (async () => {
      const hospitalResult = await refreshHospitals();
      if (mode === 'supabase' && hospitalResult.ok) {
        // Best-effort bootstrap; failures are reported per-feature, never fatal.
        track(ensureSession().then(async (sess) => {
          await fetchCostSettings();
          await fetchDrills();
          if (sess && sess.user) await fetchMyProfile();
          await flushOutbox({ force: true });
        }).catch(() => {}));
        startPolling();
      }
      return hospitalResult;
    })();
    return initPromise;
  };

  GL.backend = {
    mode,
    configured,
    init,
    refresh: refreshHospitals,
    status: () => Object.assign({}, status),
    isLive: () => status.state === 'connected' || status.state === 'stale',
    // Auth
    getSession: () => session ? Object.assign({}, session) : null,
    isSignedIn: () => Boolean(session && session.user),
    ensureSession,
    signIn,
    signUp,
    signOut,
    // Scenario sync (called fire-and-forget by the store)
    syncEnterHospital,
    syncIncidentStatus,
    syncIncidentSeverity,
    syncDrillCreated,
    syncDrillArrived,
    syncCostSoon,
    syncCostNow,
    syncProfileSoon,
    syncProfileNow,
    fetchMyProfile,
    fetchDrills,
    fetchCostSettings,
    clearRemoteDrills,
    syncRemoteIncidents,
    registerRemoteIncident,
    flushOutbox: (options) => track(flushOutbox(options)),
    flushSyncNow,
    startPolling,
    stopPolling,
    idle,
    outbox: () => outbox.slice()
  };
})(window.GL = window.GL || {});
