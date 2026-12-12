/* Setu — state, scenario engine and persistence */
(function (GL) {
  'use strict';

  const U = GL.util;
  const D = GL.data;
  const clone = (value) => {
    if (typeof structuredClone === 'function') {
      try { return structuredClone(value); } catch (e) {}
    }
    return JSON.parse(JSON.stringify(value));
  };

  const KEYS = {
    profile: 'gl.profile.v1',
    drills: 'gl.drills.v1',
    stats: 'gl.stats.v1',
    cost: 'gl.cost.v1',
    theme: 'gl.theme.v1'
  };

  const ACTIVE_PHASES = ['arming', 'awaiting', 'accepted'];
  const COUNTDOWN_SECONDS = 20;
  const AMBULANCE_MS = 9000;

  const freshScenario = (presetKey = 'rider') => {
    const preset = D.presets[presetKey] || D.presets.rider;
    return {
      phase: 'idle',
      preset: preset.key,
      spot: preset.spot,
      location: null,
      passengers: clone(preset.passengers),
      startAt: null,
      receivedAt: null,
      alertAt: null,
      acceptAt: null,
      arrivedAt: null,
      cancelledAt: null,
      failedAt: null,
      deadline: null,
      deadlineTotal: COUNTDOWN_SECONDS,
      trigger: null,
      triggerLabel: '',
      queue: [],
      declined: [],
      activeHospital: null,
      log: [],
      crashToAlert: null,
      alertToAccept: null,
      level: '',
      bystander: null,
      savedDrillId: null,
      ambulanceProgress: 0,
      autoSent: false,
      /* Backend sync identity (null in local mode / before send) */
      incidentLocalRef: null,
      incidentId: null,
      incidentRef: null
    };
  };

  const freshTriage = () => ({
    name: 'Ravi Kumar',
    age: '22',
    sex: 'Male',
    q1: false,
    q2: false,
    q3: false,
    q4: false,
    hr: '',
    sbp: '',
    rr: '',
    spo2: '',
    passengerIndex: 0,
    noticeSent: null,
    history: []
  });

  const normaliseProfile = (value) => {
    const base = clone(D.defaultProfile);
    if (!value || typeof value !== 'object') return base;
    const merged = Object.assign(base, value);
    if (!Array.isArray(merged.contacts) || !merged.contacts.length) {
      merged.contacts = clone(D.defaultProfile.contacts);
    }
    merged.contacts = merged.contacts.map((c, i) => ({
      id: c.id || 'c_' + i,
      name: c.name || '',
      relation: c.relation || '',
      phone: c.phone || ''
    }));
    return merged;
  };

  const defaultStats = () => ({ runs: 0, accepted: 0, cancelled: 0, passed: 0, failed: 0 });

  const load = () => {
    const storedProfile = U.storage.get(KEYS.profile, null);
    const storedDrills = U.storage.get(KEYS.drills, null);
    const storedStats = U.storage.get(KEYS.stats, null);
    const storedCost = U.storage.get(KEYS.cost, null);
    return {
      view: 'overview',
      profile: normaliseProfile(storedProfile),
      scenario: freshScenario('rider'),
      drills: Array.isArray(storedDrills) ? storedDrills : clone(D.sampleDrills),
      drillsSeeded: !Array.isArray(storedDrills),
      stats: Object.assign(defaultStats(), storedStats || {}),
      notices: [],
      triage: freshTriage(),
      hospitalId: 'city',
      hospitalOps: {
        city: { baysFree: 2 },
        sunrise: { baysFree: 1 },
        district: { baysFree: 1 },
        metro: { baysFree: 0 }
      },
      cost: Object.assign({ vehicles: 100, sensors: false }, storedCost || {}),
      impactSelected: 'rider',
      sidebarOpen: false,
      lastSavedAt: storedProfile && storedProfile.updatedAt ? storedProfile.updatedAt : null
    };
  };

  const state = load();

  const isActive = () => ACTIVE_PHASES.includes(state.scenario.phase);
  const isBusy = () => ['arming', 'awaiting', 'accepted'].includes(state.scenario.phase);

  const saveStats = () => U.storage.set(KEYS.stats, state.stats);
  let suppressProfileSync = false;
  const saveProfile = () => {
    state.profile.updatedAt = Date.now();
    state.lastSavedAt = state.profile.updatedAt;
    U.storage.set(KEYS.profile, state.profile);
    // Phase 5: mirror to Supabase when signed in + consent (backend decides).
    if (!suppressProfileSync && GL.backend && GL.backend.mode === 'supabase') {
      try { GL.backend.syncProfileSoon(); } catch (e) {}
    }
  };
  const saveProfileSoon = U.debounce(() => {
    saveProfile();
    const nodes = document.querySelectorAll('[data-save-state]');
    nodes.forEach((node) => {
      node.innerHTML = `<span class="saved-dot"></span> Saved ${U.icon('check')}`;
    });
  }, 450);

  const saveDrills = () => U.storage.set(KEYS.drills, state.drills);
  const saveCost = () => U.storage.set(KEYS.cost, state.cost);

  if (state.drillsSeeded) saveDrills();

  const pushLog = (text, kind = 'info') => {
    const sc = state.scenario;
    const now = Date.now();
    sc.log.push({
      id: U.uid('log'),
      at: now,
      t: sc.startAt ? Math.max(0, (now - sc.startAt) / 1000) : 0,
      text,
      kind
    });
  };

  const phaseChanged = () => {
    if (typeof GL.requestRender === 'function') GL.requestRender();
  };

  const hospitalFor = (id) => D.hospitalById(id);
  const spotFor = (id) => D.spotById(id);

  const activeHospital = () => state.scenario.activeHospital ? hospitalFor(state.scenario.activeHospital) : null;

  const candidateHospitals = () => {
    const spot = spotFor(state.scenario.spot);
    return D.hospitals
      .filter((h) => h.trauma && !state.scenario.declined.includes(h.id))
      .map((h) => ({
        hospital: h,
        distance: D.kmBetween(spot, h),
        eta: D.etaMinutes(spot, h),
        px: D.distance(spot, h)
      }))
      .sort((a, b) => a.px - b.px);
  };

  const checkedPassengers = () =>
    state.scenario.passengers.filter((p) => p.travelling !== false);

  const passengerCount = () => checkedPassengers().length;

  /** Decision support only: spread victims over trauma-capable hospitals by
      their sample free-bed counts, nearest hospital first. Returns a plan a
      person still has to confirm - nothing is dispatched from here. */
  const suggestSplit = (victimCount) => {
    const total = Math.max(0, Math.min(8, Number(victimCount) || 0));
    let left = total;
    const plan = [];
    for (const c of candidateHospitals()) {
      if (left <= 0) break;
      const free = Math.max(0, Number(c.hospital.baysFree) || 0);
      if (!free) continue;
      const take = Math.min(free, left);
      plan.push({
        hospitalId: c.hospital.id,
        name: c.hospital.shortName || c.hospital.name,
        victims: take,
        baysFree: free,
        eta: c.eta,
        km: c.distance
      });
      left -= take;
    }
    return { plan, assigned: total - left, unassigned: left, total };
  };

  const levelRank = { RED: 3, AMBER: 2, GREEN: 1, '': 0 };

  const highestLevel = () => {
    let level = state.scenario.level || '';
    state.scenario.passengers.forEach((p) => {
      if (p.travelling !== false && p.triage && levelRank[p.triage] > levelRank[level]) level = p.triage;
    });
    return level;
  };

  const addDrill = () => {
    const sc = state.scenario;
    const hospital = activeHospital();
    const drill = {
      id: U.uid('drill'),
      sample: false,
      at: Date.now(),
      hospital: hospital ? hospital.id : 'city',
      trigger: sc.triggerLabel || 'Demo run',
      spot: sc.spot,
      location: sc.location ? { lat: sc.location.lat, lng: sc.location.lng } : null,
      crashToAlert: sc.crashToAlert == null ? null : Math.round(sc.crashToAlert * 10) / 10,
      alertToAccept: sc.alertToAccept == null ? null : Math.round(sc.alertToAccept * 10) / 10,
      passengers: passengerCount(),
      level: highestLevel() || 'AMBER',
      method: 'app',
      conditions: 'sandbox',
      triggeredAt: sc.startAt || null,
      receivedAt: sc.receivedAt || null,
      acceptedAt: sc.acceptAt || null
    };
    state.drills.unshift(drill);
    if (state.drills.length > 40) state.drills.length = 40;
    saveDrills();
    sc.savedDrillId = drill.id;
    return drill;
  };

  const enterHospital = (hospital, reason) => {
    const sc = state.scenario;
    sc.activeHospital = hospital.id;
    sc.phase = 'awaiting';
    if (!sc.receivedAt) sc.receivedAt = Date.now(); // first hospital desk notified
    sc.deadline = Date.now() + COUNTDOWN_SECONDS * 1000;
    sc.deadlineTotal = COUNTDOWN_SECONDS;
    pushLog(`${hospital.name} alerted · awaiting acceptance`, 'alert');
    if (reason) pushLog(reason, 'muted');
    // Phase 2/3: create (first hospital) or reassign (pass-on) the incident row.
    if (GL.backend && GL.backend.mode === 'supabase') {
      try { GL.backend.syncEnterHospital(); } catch (e) {}
    }
    phaseChanged();
  };

  const escalate = () => {
    const sc = state.scenario;
    sc.activeHospital = null;
    const next = sc.queue.shift();
    if (next) {
      const hospital = hospitalFor(next);
      pushLog(`Passing the alert to ${hospital.name}`, 'muted');
      enterHospital(hospital);
    } else {
      sc.phase = 'failed';
      sc.failedAt = Date.now();
      sc.deadline = null;
      if (GL.backend && GL.backend.mode === 'supabase') {
        try { GL.backend.syncIncidentStatus(); } catch (e) {}
      }
      pushLog('No trauma-capable hospital accepted. Call 112 now.', 'danger');
      GL.toast('No hospital accepted. The fallback is 112.', { type: 'error', title: 'Escalate to 112' });
      phaseChanged();
    }
  };

  const API = {
    state,
    isActive,
    isBusy,
    activeHospital,
    candidateHospitals,
    checkedPassengers,
    passengerCount,
    suggestSplit,
    highestLevel,
    hospitalFor,
    spotFor,
    saveProfile,
    saveProfileSoon,
    saveStats,

    startTickHost() {},

    /** Load a scenario preset without starting a run. */
    applyPreset(key) {
      if (isBusy()) {
        GL.toast('Finish or reset the current run first.', { type: 'warning' });
        return false;
      }
      const preset = D.presets[key];
      if (!preset) return false;
      const sc = state.scenario;
      sc.preset = key;
      sc.spot = preset.spot;
      sc.location = null;
      sc.passengers = clone(preset.passengers);
      sc.phase = 'idle';
      sc.startAt = null;
      sc.deadline = null;
      sc.log = [];
      sc.activeHospital = null;
      sc.declined = [];
      sc.queue = [];
      sc.level = '';
      sc.savedDrillId = null;
      sc.incidentLocalRef = null;
      sc.incidentId = null;
      sc.incidentRef = null;
      return true;
    },

    useProfilePassenger() {
      if (isBusy()) {
        GL.toast('Finish or reset the current run first.', { type: 'warning' });
        return false;
      }
      const p = state.profile;
      const sc = state.scenario;
      sc.preset = 'profile';
      sc.spot = 'east';
      sc.location = null;
      sc.passengers = [{
        id: U.uid('pax'),
        name: `${p.name || 'You'}${p.age ? ', ' + p.age : ''} · your card`,
        bloodGroup: p.bloodGroup || 'Unknown',
        notes: [p.allergies && p.allergies !== 'None' ? p.allergies + ' allergy' : '', p.conditions && p.conditions !== 'None' ? p.conditions : ''].filter(Boolean).join(' · ') || 'Medical card saved',
        travelling: true,
        triage: ''
      }];
      sc.phase = 'idle';
      sc.startAt = null;
      sc.deadline = null;
      sc.log = [];
      sc.activeHospital = null;
      sc.declined = [];
      sc.level = '';
      sc.incidentLocalRef = null;
      sc.incidentId = null;
      sc.incidentRef = null;
      return true;
    },

    setSpot(id) {
      if (isBusy()) {
        GL.toast('Reset the current run to change the location.', { type: 'warning' });
        return false;
      }
      if (!D.spots.some((s) => s.id === id)) return false;
      state.scenario.spot = id;
      return true;
    },

    start(trigger = 'sensor', options = {}) {
      if (isBusy()) return false;
      const sc = state.scenario;
      if (!checkedPassengers().length) {
        GL.toast('Tick at least one person travelling first.', { type: 'warning' });
        return false;
      }
      const now = Date.now();
      sc.phase = 'arming';
      sc.startAt = now;
      sc.receivedAt = null;
      sc.alertAt = null;
      sc.acceptAt = null;
      sc.arrivedAt = null;
      sc.cancelledAt = null;
      sc.failedAt = null;
      sc.deadline = now + COUNTDOWN_SECONDS * 1000;
      sc.deadlineTotal = COUNTDOWN_SECONDS;
      sc.trigger = trigger;
      sc.triggerLabel = options.label || (trigger === 'profile' ? 'Setu card scanned' : 'Crash sensor');
      sc.queue = [];
      sc.declined = [];
      sc.activeHospital = null;
      sc.log = [];
      sc.crashToAlert = null;
      sc.alertToAccept = null;
      sc.bystander = options.bystander || null;
      sc.location = options.location || null;
      sc.autoSent = false;
      sc.savedDrillId = null;
      sc.level = options.level || '';
      sc.ambulanceProgress = 0;
      sc.incidentLocalRef = U.uid('inc');
      sc.incidentId = null;
      sc.incidentRef = null;
      state.stats.runs += 1;
      saveStats();
      pushLog(options.firstLog || 'Crash detected. 20-second cancel window started.', 'trigger');
      if (sc.location) {
        pushLog('GPS location attached · ' + sc.location.lat.toFixed(5) + ', ' + sc.location.lng.toFixed(5) +
          (sc.location.accuracy ? ' (±' + Math.round(sc.location.accuracy) + ' m)' : ''), 'muted');
      }
      if (options.extraLog) pushLog(options.extraLog, 'muted');
      phaseChanged();
      return true;
    },

    cancel(reason = 'Cancelled by the traveller') {
      const sc = state.scenario;
      if (sc.phase !== 'arming') return false;
      sc.phase = 'cancelled';
      sc.cancelledAt = Date.now();
      sc.deadline = null;
      state.stats.cancelled += 1;
      saveStats();
      pushLog(reason + '. Nothing was sent.', 'muted');
      phaseChanged();
      return true;
    },

    sendNow(auto = false) {
      const sc = state.scenario;
      if (sc.phase !== 'arming') return false;
      const now = Date.now();
      sc.autoSent = auto;
      sc.crashToAlert = (now - sc.startAt) / 1000;
      sc.alertAt = now;
      sc.deadline = null;
      sc.phase = 'dispatching';
      pushLog(
        auto
          ? `Cancel window closed after ${Math.round(sc.crashToAlert)}s. Alert sent automatically.`
          : `Alert sent ${sc.crashToAlert < 10 ? sc.crashToAlert.toFixed(1) : Math.round(sc.crashToAlert)}s after detection.`,
        'send'
      );
      const candidates = candidateHospitals();
      if (!candidates.length) {
        sc.phase = 'failed';
        sc.failedAt = now;
        pushLog('No trauma-capable hospital available. Call 112 now.', 'danger');
        phaseChanged();
        return false;
      }
      sc.queue = candidates.slice(1).map((c) => c.hospital.id);
      const first = candidates[0].hospital;
      enterHospital(first);
      GL.toast(`Alert delivered to ${first.name}.`, {
        type: 'info',
        title: 'Medical card sent',
        duration: 3800
      });
      return true;
    },

    pass(reason) {
      const sc = state.scenario;
      if (sc.phase !== 'awaiting') return false;
      const hospital = activeHospital();
      if (!hospital) return false;
      sc.declined.push(hospital.id);
      sc.activeHospital = null;
      sc.deadline = null;
      state.stats.passed += 1;
      saveStats();
      pushLog(`${hospital.name} passed${reason ? ' · ' + reason : ''}`, 'warning');
      if (sc.queue.length) {
        const nextId = sc.queue.shift();
        const next = hospitalFor(nextId);
        pushLog(`Alert moves on to ${next.name}`, 'muted');
        enterHospital(next);
      } else {
        escalate();
      }
      return true;
    },

    accept() {
      const sc = state.scenario;
      if (sc.phase !== 'awaiting') return false;
      const hospital = activeHospital();
      if (!hospital) return false;
      const now = Date.now();
      sc.acceptAt = now;
      sc.phase = 'accepted';
      sc.alertToAccept = (now - sc.alertAt) / 1000;
      sc.deadline = null;
      sc.ambulanceProgress = 0;
      sc.arrivedAt = null;
      state.stats.accepted += 1;
      saveStats();
      pushLog(`${hospital.name} accepted · ${hospital.team} assigned`, 'accept');
      pushLog('Medical card opened by the trauma team', 'muted');
      addDrill();
      // Phase 3/4/6: patch incident to accepted and mirror the drill log row.
      if (GL.backend && GL.backend.mode === 'supabase') {
        try {
          GL.backend.syncIncidentStatus();
          GL.backend.syncDrillCreated();
        } catch (e) {}
      }
      GL.toast(`${hospital.name} accepted. The trauma team has the card.`, {
        type: 'success',
        title: 'Hospital handshake complete',
        duration: 4800
      });
      phaseChanged();
      return true;
    },

    arrive() {
      const sc = state.scenario;
      if (sc.phase !== 'accepted') return false;
      sc.phase = 'arrived';
      sc.arrivedAt = Date.now();
      sc.ambulanceProgress = 1;
      if (GL.backend && GL.backend.mode === 'supabase') {
        try {
          GL.backend.syncIncidentStatus();
          GL.backend.syncDrillArrived();
        } catch (e) {}
      }
      pushLog('Ambulance on scene · handover begins', 'accept');
      GL.toast('Ambulance on scene. Handover begins.', { type: 'success' });
      phaseChanged();
      return true;
    },

    reset(options = {}) {
      const sc = state.scenario;
      const keepPeople = options.keepPeople !== false;
      const spot = sc.spot;
      const passengers = clone(sc.passengers);
      const preset = sc.preset;
      const fresh = freshScenario(preset || 'rider');
      fresh.spot = spot;
      if (keepPeople) fresh.passengers = passengers;
      fresh.preset = preset || 'rider';
      state.scenario = fresh;
      phaseChanged();
      return true;
    },

    /** A bystander report: creates unregistered patients and alerts immediately. */
    startBystander(data) {
      if (isBusy()) {
        GL.toast('Finish or reset the current run first.', { type: 'warning' });
        return false;
      }
      const signs = data.signs || {};
      const marked = ['unconscious', 'bleeding', 'breathing', 'trapped'].filter((k) => signs[k]);
      const noSigns = Boolean(data.noSigns) && marked.length === 0;
      const victims = Math.max(1, Math.min(4, Number(data.victims) || 1));
      // Legacy direct answers are still accepted; otherwise the picture
      // answers map onto the same fields. Unreported is treated as "Not sure".
      const awake = data.awake || (signs.unconscious ? 'No' : (noSigns ? 'Yes' : 'Not sure'));
      const breathing = data.breathing || (signs.breathing ? 'No' : (noSigns ? 'Yes' : 'Not sure'));
      const bleeding = data.bleeding || (signs.bleeding ? 'Yes' : (noSigns ? 'No' : 'Not sure'));
      const ageGroup = data.ageGroup || 'Adult';
      // Unknown answers are treated as critical (RED), never as reassuring.
      const critical = [awake, breathing, bleeding].includes('Not sure') ||
        awake === 'No' || breathing === 'No' || bleeding === 'Yes';
      const level = critical ? 'RED' : 'AMBER';
      const seen = [
        signs.unconscious && 'unconscious',
        signs.bleeding && 'heavy bleeding',
        signs.breathing && 'breathing trouble',
        signs.trapped && 'trapped'
      ].filter(Boolean);
      const seenText = seen.length ? seen.join(' · ') : (noSigns ? 'no danger signs seen' : 'signs not reported');
      const sc = state.scenario;
      sc.preset = 'bystander';
      sc.spot = data.spot || 'north';
      sc.passengers = Array.from({ length: victims }, (_, i) => ({
        id: U.uid('pax'),
        name: `Unknown ${ageGroup.toLowerCase()} pedestrian`,
        bloodGroup: 'Unknown',
        notes: `Bystander · victim ${i + 1} of ${victims} · ${seenText}${data.note ? ' · ' + data.note : ''}`,
        travelling: true,
        triage: level
      }));
      sc.phase = 'idle';
      sc.startAt = Date.now();
      sc.log = [];
      sc.deadline = null;
      sc.activeHospital = null;
      sc.declined = [];
      sc.queue = [];
      sc.level = level;
      sc.bystander = {
        victims,
        signs: { unconscious: Boolean(signs.unconscious), bleeding: Boolean(signs.bleeding), breathing: Boolean(signs.breathing), trapped: Boolean(signs.trapped) },
        noSigns, awake, breathing, bleeding, ageGroup, note: data.note || ''
      };
      sc.location = (GL.sensor && GL.sensor.status && GL.sensor.status().location) || null;
      sc.crashToAlert = null;
      sc.alertToAccept = null;
      sc.acceptAt = null;
      sc.arrivedAt = null;
      sc.cancelledAt = null;
      sc.failedAt = null;
      sc.ambulanceProgress = 0;
      sc.savedDrillId = null;
      sc.autoSent = false;
      sc.incidentLocalRef = U.uid('inc');
      sc.incidentId = null;
      sc.incidentRef = null;
      sc.trigger = 'bystander';
      sc.triggerLabel = 'Bystander report';
      sc.deadlineTotal = COUNTDOWN_SECONDS;
      state.stats.runs += 1;
      saveStats();
      pushLog(`Bystander report received · ${victims} ${victims === 1 ? 'person' : 'people'} · no registration required`, 'trigger');
      pushLog(`Bystander sees: ${seenText}.`, 'muted');
      pushLog(sc.location
        ? 'GPS location attached · ' + sc.location.lat.toFixed(5) + ', ' + sc.location.lng.toFixed(5) + '. Blood group unknown → O− protocol.'
        : 'Location captured from the scanner. Blood group unknown → O− protocol.', 'muted');
      const candidates = candidateHospitals();
      if (!candidates.length) {
        sc.phase = 'failed';
        sc.failedAt = Date.now();
        pushLog('No trauma-capable hospital available. Call 112 now.', 'danger');
        phaseChanged();
        return false;
      }
      sc.alertAt = Date.now();
      sc.queue = candidates.slice(1).map((c) => c.hospital.id);
      sc.phase = 'dispatching';
      enterHospital(candidates[0].hospital);
      GL.toast('Bystander report sent. Call 112 if you have not already.', {
        type: 'emergency',
        title: 'Unknown patient · O− protocol',
        duration: 6000
      });
      return true;
    },

    /** Countdown + ambulance engine. Returns true when the phase changes. */
    tick() {
      const sc = state.scenario;
      if (!sc || !sc.phase) return false;
      const now = Date.now();
      if (sc.phase === 'arming' && sc.deadline && now >= sc.deadline) {
        this.sendNow(true);
        return true;
      }
      if (sc.phase === 'awaiting' && sc.deadline && now >= sc.deadline) {
        const hospital = activeHospital();
        this.pass('no answer in 20s');
        if (hospital) {
          GL.toast(`${hospital.name} did not respond in time. Alert moved on.`, {
            type: 'warning', title: 'Auto-pass', duration: 4200
          });
        }
        return true;
      }
      if (sc.phase === 'accepted' && sc.acceptAt) {
        const progress = Math.min(1, (now - sc.acceptAt) / AMBULANCE_MS);
        sc.ambulanceProgress = progress;
        if (progress >= 1) {
          this.arrive();
          return true;
        }
      }
      return false;
    },

    ambulanceProgress() {
      const sc = state.scenario;
      if (sc.phase === 'arrived') return 1;
      if (sc.phase !== 'accepted' || !sc.acceptAt) return 0;
      return Math.min(1, (Date.now() - sc.acceptAt) / AMBULANCE_MS);
    },

    isActiveRun: isActive,

    /** ---- Triage ---------------------------------------------------- */
    assess(t = state.triage) {
      const q = { q1: !!t.q1, q2: !!t.q2, q3: !!t.q3, q4: !!t.q4 };
      const hr = Number(t.hr) || 0;
      const sbp = Number(t.sbp) || 0;
      const rr = Number(t.rr) || 0;
      const spo2 = Number(t.spo2) || 0;
      const age = Number(t.age) || null;
      const child = age != null && age < 16;
      const si = !child && hr > 0 && sbp > 0 ? hr / sbp : null;
      const any = q.q1 || q.q2 || q.q3 || q.q4 || hr > 0 || sbp > 0 || rr > 0 || spo2 > 0;
      const red = q.q1 || q.q2 || q.q3 || (!child && si != null && si >= 1);
      const amber = !red && (q.q4 || (!child && si != null && si > 0.7));
      const level = !any ? 'UNCHECKED' : red ? 'RED' : amber ? 'AMBER' : 'GREEN';
      const advice = [];
      if (!any) {
        advice.push({ icon: 'info', text: 'Tick what you can see, or enter the crew’s pulse and BP.', tone: 'muted' });
      } else {
        if (level === 'RED') {
          advice.push({ icon: 'phone', text: 'Call 112 now. Keep the person still unless there is immediate danger.', tone: 'red' });
        } else if (level === 'AMBER') {
          advice.push({ icon: 'alert', text: 'Get a doctor to check now. Do not leave the person alone.', tone: 'amber' });
        } else {
          advice.push({ icon: 'check-circle', text: 'No warning signs entered. A medical check is still wise.', tone: 'green' });
        }
        if (q.q2) advice.push({ icon: 'heart', text: 'If not breathing normally, start CPR if trained. Put the phone on speaker.', tone: 'red' });
        if (q.q3) advice.push({ icon: 'droplet', text: 'Press firmly on the wound with a clean cloth. Do not remove it.', tone: 'red' });
        if (q.q1 && !q.q2) advice.push({ icon: 'person', text: 'If unconscious but breathing, use the recovery position.', tone: 'amber' });
        if (q.q4) advice.push({ icon: 'clock', text: 'High-speed impact: tell the hospital the crash mechanism.', tone: 'amber' });
        if (child) advice.push({ icon: 'shield', text: 'Child: the adult shock index is not used. Ask for a paediatric check.', tone: 'amber' });
        if (si != null) {
          advice.push({
            icon: 'activity',
            text: si >= 0.9 ? `Shock index ${si.toFixed(2)} suggests significant blood loss. Mention it to the crew.` : `Shock index ${si.toFixed(2)}. Trend matters more than one reading.`,
            tone: si >= 0.9 ? 'red' : 'muted'
          });
        } else if (!child && (hr || sbp)) {
          advice.push({ icon: 'activity', text: 'Enter both pulse and systolic BP to calculate the shock index.', tone: 'muted' });
        }
        if (level === 'RED') advice.push({ icon: 'hospital', text: 'Tell the hospital: trauma team on arrival, O− blood on standby.', tone: 'red' });
        else if (level === 'AMBER') advice.push({ icon: 'hospital', text: 'Tell the hospital: urgent review on arrival.', tone: 'amber' });
      }
      return {
        level, si, child, age, hr, sbp, rr, spo2, q, any, advice,
        bloodNeed: level === 'RED' || q.q3 || (si != null && si >= 1),
        shockLabel: si == null ? 'Not calculated' : si.toFixed(2),
        vitalLine: [
          hr ? `HR ${hr}` : '', sbp ? `SBP ${sbp}` : '', rr ? `RR ${rr}` : '', spo2 ? `SpO₂ ${spo2}%` : ''
        ].filter(Boolean).join(' · ')
      };
    },

    attachAssessment() {
      const assessment = this.assess();
      if (assessment.level === 'UNCHECKED') {
        GL.toast('Add at least one observation first.', { type: 'warning' });
        return false;
      }
      const p = state.scenario.passengers[Number(state.triage.passengerIndex) || 0];
      if (!p) {
        GL.toast('No crash card is loaded. Add a person in the demo.', { type: 'warning' });
        return false;
      }
      p.triage = assessment.level;
      state.scenario.level = highestLevel();
      if (GL.backend && GL.backend.mode === 'supabase') {
        try { GL.backend.syncIncidentSeverity(); } catch (e) {}
      }
      GL.toast(`${assessment.level} attached to ${U.firstName(p.name)}’s hospital card.`, { type: 'success' });
      return true;
    },

    addNotice(payload = {}) {
      const assessment = this.assess();
      if (assessment.level === 'UNCHECKED') {
        GL.toast('Add observations before notifying the hospital.', { type: 'warning' });
        return false;
      }
      const hospital = hospitalFor(state.hospitalId);
      const notice = {
        id: U.uid('notice'),
        at: Date.now(),
        name: payload.name || state.triage.name || 'Unnamed patient',
        hospitalId: hospital.id,
        level: assessment.level,
        summary: assessment.vitalLine || 'Bystander observation only',
        si: assessment.si,
        eta: payload.eta || 9,
        note: assessment.advice.map((a) => a.text).join(' '),
        status: 'new'
      };
      state.notices.unshift(notice);
      state.triage.noticeSent = notice.id;
      state.triage.history.unshift({
        id: notice.id, at: now(), name: notice.name, level: notice.level, hospital: hospital.shortName
      });
      state.triage.history = state.triage.history.slice(0, 5);
      GL.toast(`Pre-arrival notice sent to ${hospital.name}.`, {
        type: 'success', title: 'Hospital notified', duration: 4500
      });
      return notice;
    },

    ackNotice(id) {
      const notice = state.notices.find((n) => n.id === id);
      if (!notice) return false;
      notice.status = 'ack';
      notice.ackAt = Date.now();
      GL.toast(`${notice.name} acknowledged by ${hospitalFor(notice.hospitalId).shortName}.`, { type: 'success' });
      return true;
    },

    dismissNotice(id) {
      state.notices = state.notices.filter((n) => n.id !== id);
      return true;
    },

    adjustBays(hospitalId, delta) {
      const hospital = hospitalFor(hospitalId);
      const ops = state.hospitalOps[hospitalId];
      if (!ops) return;
      ops.baysFree = U.clamp((ops.baysFree || 0) + delta, 0, hospital.bays);
      return ops.baysFree;
    },

    setHospital(id) {
      if (!D.hospitals.some((h) => h.id === id)) return false;
      state.hospitalId = id;
      return true;
    },

    /** ---- Profile --------------------------------------------------- */
    profileCompleteness() {
      const p = state.profile;
      const checks = [
        p.name, p.age, p.bloodGroup && p.bloodGroup !== 'Unknown', p.allergies, p.medications,
        p.conditions, p.phone, p.contacts && p.contacts.length, p.consent
      ];
      const done = checks.filter(Boolean).length;
      return { done, total: checks.length, pct: Math.round((done / checks.length) * 100) };
    },

    resetProfile() {
      state.profile = clone(D.defaultProfile);
      saveProfile();
      GL.toast('Medical card reset to the sample profile.', { type: 'info' });
    },

    addContact() {
      if (state.profile.contacts.length >= 3) {
        GL.toast('Three emergency contacts is the maximum.', { type: 'info' });
        return false;
      }
      state.profile.contacts.push({ id: U.uid('contact'), name: '', relation: '', phone: '' });
      GL.render();
      return true;
    },

    removeContact(id) {
      if (state.profile.contacts.length <= 1) {
        GL.toast('Keep at least one emergency contact.', { type: 'warning' });
        return false;
      }
      state.profile.contacts = state.profile.contacts.filter((c) => c.id !== id);
      saveProfile();
      GL.render();
      return true;
    },

    /** ---- Drills / impact ------------------------------------------ */
    median(values) {
      const nums = values.filter((v) => Number.isFinite(Number(v)) && v != null).map(Number).sort((a, b) => a - b);
      if (!nums.length) return null;
      const mid = Math.floor(nums.length / 2);
      return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
    },

    drillSummary() {
      const accepted = state.drills.filter((d) => d.alertToAccept != null);
      const recent = accepted.slice(0, 12);
      const crashTimes = recent.map((d) => d.crashToAlert).filter((v) => v != null);
      const alertTimes = recent.map((d) => d.alertToAccept).filter((v) => v != null);
      return {
        count: state.drills.length,
        accepted: accepted.length,
        medianCrashToAlert: this.median(crashTimes),
        medianAlertToAccept: this.median(alertTimes),
        last: state.drills[0] || null,
        underTarget: crashTimes.filter((v) => v <= 60).length,
        totalTimed: crashTimes.length
      };
    },

    clearDrills() {
      state.drills = [];
      saveDrills();
      if (GL.backend && GL.backend.mode === 'supabase') {
        try { GL.backend.clearRemoteDrills(); } catch (e) {}
      }
      GL.render();
      GL.toast(GL.backend && GL.backend.mode === 'supabase'
        ? 'Local drill history cleared. Shared demo rows stay in the database.'
        : 'Drill history cleared.', { type: 'info' });
    },

    seedDrills() {
      state.drills = clone(D.sampleDrills);
      saveDrills();
    },

    exportDrillsCSV() {
      const rows = [
        ['time', 'triggered_at', 'hospital_received_at', 'accepted_at', 'trigger', 'hospital', 'spot', 'lat', 'lng', 'crash_to_alert_s', 'alert_to_accept_s', 'people', 'triage_level', 'method', 'conditions', 'source'],
        ...state.drills.map((d) => [
          new Date(d.at).toISOString(),
          d.triggeredAt ? new Date(d.triggeredAt).toISOString() : '',
          d.receivedAt ? new Date(d.receivedAt).toISOString() : '',
          d.acceptedAt ? new Date(d.acceptedAt).toISOString() : '',
          d.trigger,
          hospitalFor(d.hospital).name,
          spotFor(d.spot).name,
          d.location ? d.location.lat : '',
          d.location ? d.location.lng : '',
          d.crashToAlert == null ? '' : d.crashToAlert,
          d.alertToAccept == null ? '' : d.alertToAccept,
          d.passengers || '',
          d.level || '',
          d.method || 'app',
          d.conditions || 'sandbox',
          d.sample ? 'sample' : 'demo'
        ])
      ];
      const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
      return U.downloadFile('goldenlink-drills.csv', csv, 'text/csv;charset=utf-8');
    },

    /** ---- Cost ------------------------------------------------------ */
    costRange() {
      const n = Number(state.cost.vehicles) || 0;
      const hardwareMin = n * (state.cost.sensors ? D.costs.sensorMin : D.costs.stickerMin);
      const hardwareMax = n * (state.cost.sensors ? D.costs.sensorMax : D.costs.stickerMax);
      return {
        n,
        hardwareMin,
        hardwareMax,
        totalMin: D.costs.software + hardwareMin,
        totalMax: D.costs.software + hardwareMax
      };
    },

    setCost(partial) {
      Object.assign(state.cost, partial);
      saveCost();
      if (GL.backend && GL.backend.mode === 'supabase') {
        try { GL.backend.syncCostSoon(); } catch (e) {}
      }
    },

    /** Apply cost_settings from Supabase without re-triggering an upsert. */
    applyRemoteCost(cost) {
      if (!cost || typeof cost !== 'object') return false;
      const next = {
        vehicles: Math.min(10000, Math.max(1, Math.round(Number(cost.vehicles) || 100))),
        sensors: Boolean(cost.sensors)
      };
      if (state.cost.vehicles === next.vehicles && state.cost.sensors === next.sensors) return false;
      state.cost = next;
      saveCost();
      return true;
    },

    /** Merge drill_logs rows from Supabase into the local drill list. */
    mergeRemoteDrills(remoteDrills) {
      if (!Array.isArray(remoteDrills) || !remoteDrills.length) return false;
      const byId = new Map(state.drills.map((d) => [d.id, d]));
      let changed = false;
      remoteDrills.forEach((remote) => {
        if (!remote || !remote.id) return;
        const existing = byId.get(remote.id);
        if (!existing) {
          byId.set(remote.id, remote);
          changed = true;
          return;
        }
        const merged = Object.assign({}, existing, remote);
        if (JSON.stringify(merged) !== JSON.stringify(existing)) {
          byId.set(remote.id, merged);
          changed = true;
        }
      });
      if (!changed) return false;
      state.drills = Array.from(byId.values()).sort((a, b) => b.at - a.at).slice(0, 40);
      saveDrills();
      return true;
    },

    /** Apply a cloud medical profile without echoing it straight back up. */
    applyRemoteProfile(remoteProfile) {
      if (!remoteProfile || typeof remoteProfile !== 'object') return false;
      const clean = {};
      Object.keys(remoteProfile).forEach((key) => {
        if (remoteProfile[key] !== undefined) clean[key] = remoteProfile[key];
      });
      suppressProfileSync = true;
      try {
        state.profile = normaliseProfile(Object.assign({}, state.profile, clean));
        saveProfile();
      } finally {
        suppressProfileSync = false;
      }
      return true;
    },

    /**
     * Hydrate a Supabase incident (created on another device/tab) into the
     * local scenario so Hospital Ops can accept it with the normal buttons.
     */
    hydrateRemoteIncident(row) {
      if (!row || !row.id || isBusy()) return false;
      const loc = row.location && typeof row.location === 'object' ? row.location : {};
      const spotId = D.spots.some((s) => s.id === loc.spot_id) ? loc.spot_id : 'north';
      let passengers = [];
      if (Array.isArray(loc.passengers) && loc.passengers.length) {
        passengers = loc.passengers.slice(0, 8).map((p, i) => ({
          id: U.uid('pax'),
          name: String((p && p.name) || 'Unnamed'),
          bloodGroup: (p && p.bloodGroup) || 'Unknown',
          notes: String((p && p.notes) || ''),
          travelling: true,
          triage: (p && p.triage) || ''
        })).filter((p) => p.name);
      }
      if (!passengers.length) {
        passengers = [{
          id: U.uid('pax'),
          name: row.patient_name || 'Unknown patient',
          bloodGroup: row.blood_group || 'Unknown',
          notes: row.notes || '',
          travelling: true,
          triage: row.severity || ''
        }];
      }
      const createdMs = row.created_at ? Date.parse(row.created_at) : NaN;
      const startAt = Number.isFinite(createdMs) ? createdMs : Date.now();
      const acceptedStatus = row.status === 'accepted' || row.status === 'en_route';
      const updatedMs = row.updated_at ? Date.parse(row.updated_at) : NaN;
      const acceptAt = acceptedStatus && Number.isFinite(updatedMs) ? updatedMs : null;
      const timings = loc.timings && typeof loc.timings === 'object' ? loc.timings : {};

      const fresh = freshScenario('profile');
      fresh.phase = acceptedStatus ? 'accepted' : 'awaiting';
      fresh.preset = row.source === 'bystander' ? 'bystander' : 'profile';
      const rawBystander = loc.bystander && typeof loc.bystander === 'object' ? loc.bystander : null;
      const bySigns = rawBystander && rawBystander.signs && typeof rawBystander.signs === 'object' ? rawBystander.signs : {};
      const byNoSigns = Boolean(rawBystander && rawBystander.noSigns);
      fresh.bystander = rawBystander ? {
        victims: Math.max(1, Math.min(4, Number(rawBystander.victims) || passengers.length || 1)),
        signs: {
          unconscious: Boolean(bySigns.unconscious),
          bleeding: Boolean(bySigns.bleeding),
          breathing: Boolean(bySigns.breathing),
          trapped: Boolean(bySigns.trapped)
        },
        noSigns: byNoSigns,
        ageGroup: String(rawBystander.ageGroup || 'Adult').slice(0, 20),
        awake: bySigns.unconscious ? 'No' : (byNoSigns ? 'Yes' : 'Not sure'),
        breathing: bySigns.breathing ? 'No' : (byNoSigns ? 'Yes' : 'Not sure'),
        bleeding: bySigns.bleeding ? 'Yes' : (byNoSigns ? 'No' : 'Not sure'),
        note: ''
      } : null;
      fresh.spot = spotId;
      fresh.location = loc.position && typeof loc.position === 'object' &&
        Number.isFinite(Number(loc.position.lat)) && Number.isFinite(Number(loc.position.lng))
        ? { lat: Number(loc.position.lat), lng: Number(loc.position.lng), accuracy: loc.position.accuracy == null ? null : Number(loc.position.accuracy), at: loc.position.at || null }
        : null;
      fresh.passengers = passengers;
      fresh.startAt = startAt;
      fresh.alertAt = startAt;
      fresh.acceptAt = acceptAt;
      fresh.arrivedAt = row.status === 'arrived' && Number.isFinite(updatedMs) ? updatedMs : null;
      fresh.deadline = acceptedStatus ? null : Date.now() + COUNTDOWN_SECONDS * 1000;
      fresh.deadlineTotal = COUNTDOWN_SECONDS;
      fresh.trigger = row.source || 'manual';
      fresh.triggerLabel = row.source === 'bystander' ? 'Bystander report' : 'Crash alert (synced)';
      fresh.queue = [];
      fresh.declined = [];
      fresh.activeHospital = row.hospital_id || null;
      fresh.level = row.severity || '';
      fresh.crashToAlert = timings.crash_to_alert == null ? null : Number(timings.crash_to_alert);
      fresh.alertToAccept = acceptAt && startAt ? Math.max(0, (acceptAt - startAt) / 1000) : null;
      fresh.ambulanceProgress = 0;
      fresh.incidentLocalRef = loc.client_ref || U.uid('inc');
      fresh.incidentId = row.id;
      fresh.incidentRef = row.public_ref || null;
      state.scenario = fresh;
      if (row.hospital_id && D.hospitals.some((h) => h.id === row.hospital_id)) {
        state.hospitalId = row.hospital_id;
      }
      state.stats.runs += 1;
      saveStats();
      if (GL.backend && typeof GL.backend.registerRemoteIncident === 'function') {
        try { GL.backend.registerRemoteIncident(fresh.incidentLocalRef, row); } catch (e) {}
      }
      pushLog(`Live drill incident synced from Supabase · ${row.public_ref || row.id}`, 'alert');
      pushLog('Created on another device. Accept or pass it here.', 'muted');
      phaseChanged();
      return true;
    },

    /** Apply a status change another device made to our incident. */
    applyRemoteStatus(row) {
      if (!row || !row.id) return false;
      const sc = state.scenario;
      if (sc.incidentId !== row.id) return false;
      const updatedMs = row.updated_at ? Date.parse(row.updated_at) : NaN;
      const at = Number.isFinite(updatedMs) ? updatedMs : Date.now();
      if ((row.status === 'accepted' || row.status === 'en_route') && sc.phase === 'awaiting') {
        const hospital = row.hospital_id ? hospitalFor(row.hospital_id) : activeHospital();
        sc.phase = 'accepted';
        sc.acceptAt = at;
        sc.alertToAccept = sc.alertAt ? Math.max(0, (at - sc.alertAt) / 1000) : null;
        sc.deadline = null;
        sc.ambulanceProgress = 0;
        if (row.hospital_id) sc.activeHospital = row.hospital_id;
        pushLog(`${hospital ? hospital.name : 'Hospital'} accepted (synced from Supabase)`, 'accept');
        pushLog('Ambulance en route · demo animation running', 'muted');
        phaseChanged();
        return true;
      }
      if (row.status === 'awaiting' && sc.phase === 'awaiting' &&
          row.hospital_id && row.hospital_id !== sc.activeHospital) {
        sc.activeHospital = row.hospital_id;
        sc.deadline = Date.now() + COUNTDOWN_SECONDS * 1000;
        state.hospitalId = row.hospital_id;
        pushLog(`Alert reassigned to ${hospitalFor(row.hospital_id).name} (synced)`, 'muted');
        phaseChanged();
        return true;
      }
      if (row.status === 'arrived' && sc.phase === 'accepted') {
        sc.phase = 'arrived';
        sc.arrivedAt = at;
        sc.ambulanceProgress = 1;
        pushLog('Ambulance on scene (synced from Supabase)', 'accept');
        phaseChanged();
        return true;
      }
      if (row.status === 'failed' && sc.phase === 'awaiting') {
        sc.phase = 'failed';
        sc.failedAt = at;
        sc.deadline = null;
        pushLog('Escalated to 112 (synced from Supabase)', 'danger');
        phaseChanged();
        return true;
      }
      return false;
    },

    /** ---- Session helpers ------------------------------------------ */
    resetTriage() {
      state.triage = freshTriage();
    },

    setTriageField(field, value) {
      state.triage[field] = value;
    },

    useTriagePassenger(index) {
      const p = state.scenario.passengers[index];
      if (!p) return false;
      state.triage.passengerIndex = index;
      state.triage.name = String(p.name || '').replace(/,\s*\d+.*$/, '').replace(/\s*·.*$/, '') || 'Unnamed patient';
      const age = U.parseAge(p.name);
      if (age) state.triage.age = String(age);
      state.triage.noticeSent = null;
      return true;
    },

    setView(view) {
      state.view = view;
    },

    phaseLabel() {
      const sc = state.scenario;
      return {
        idle: 'Ready', arming: 'Cancel window', dispatching: 'Sending alert', awaiting: 'Awaiting hospital',
        accepted: 'Accepted · ambulance en route', arrived: 'Ambulance on scene', cancelled: 'Cancelled',
        failed: 'Escalated to 112'
      }[sc.phase] || 'Ready';
    }
  };

  const now = () => Date.now();

  GL.store = API;
})(window.GL = window.GL || {});
