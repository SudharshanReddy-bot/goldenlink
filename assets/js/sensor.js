/* Setu — real phone-motion crash sensor (DeviceMotion + optional speed)
   -------------------------------------------------------------------------
   Listens to the phone's accelerometer (accelerationIncludingGravity).
   A slow gravity estimate is tracked per axis; the *dynamic* acceleration
   (sample minus gravity estimate) is what a jerk/shake/impact produces.

   Crash logic (impact + stop signature):
     1. IMPACT  dynamic g crosses the user threshold (default 2.2g).
     2. CONFIRM within 4.5s by either
        a. speed evidence (when the browser exposes GPS speed): the speed
           before impact was >= 25 km/h and it either drops below 8 km/h
           or falls by >= 15 km/h, or
        b. stop evidence (no GPS): the phone goes quiet (< 0.32g) for
           900ms straight, which is what a vehicle coming to rest looks
           like. Continued shaking never confirms.
   A known walking speed (< 10 km/h) at impact is ignored outright.
   Only then does the existing demo engine start through the normal path:
   GL.store.start('sensor') opens the 20-second cancel window, so a false
   positive can be stood down with one tap.

   Browser reality check (the panel in Live Demo says this too):
   * iOS Safari needs a user-gesture permission prompt (handled on Enable).
   * Chrome/Android needs a secure context: https:// hosting or localhost.
     On a plain http:// LAN address many phones report the sensor as
     unavailable — use the hosted HTTPS link for the shake test.
   * Desktop browsers expose DeviceMotionEvent but it never fires; the
     "Simulate jerk" button feeds synthetic samples through the same code
     path so the pipeline can be verified on a PC.

   This is a demo-grade detector, not a certified crash-detection system:
   thresholds are user-tunable, aggravated by how the phone is carried
   (hand vs pocket vs mount), and every trigger still goes through the
   hospital-acceptance handshake simulation. No real emergency call is
   ever placed by this module.
   ------------------------------------------------------------------------- */
(function (GL) {
  'use strict';

  const U = GL.util;
  const KEY = 'gl.sensor.v1';
  const G0 = 9.80665;

  /* Detection tuning */
  const IMPACT_WINDOW_MS = 4500;   // window to show a stop signature after impact
  const QUIET_MS = 900;            // sustained rest = vehicle stopped
  const QUIET_LONG_MS = 1500;      // moderate no-GPS impacts need longer stillness
  const STRONG_PEAK_G = 4;         // above this peak, 900 ms is enough
  const QUIET_G = 0.32;            // dynamic g considered "at rest"
  const GRAVITY_FREEZE_G = 1.5;    // don't let a real impact be absorbed by the filter
  const STRONG_IMPACT_G = 6;       // very strong impact: never gated by walking speed
  const TRIGGER_COOLDOWN_MS = 6000;
  const SPEED_STALE_MS = 8000;     // old GPS speed is ignored
  const WALK_SPEED_KMH = 10;       // known speed below this = not a crash...
  const MIN_CRASH_SPEED_KMH = 25;  // speed needed before a crash-speed check
  const STOP_SPEED_KMH = 8;        // post-impact speed = stopped
  const SPEED_DROP_KMH = 15;       // or a drop this large

  function clampThreshold(v) {
    return Math.round(Math.min(5, Math.max(1.2, Number(v) || 2.2)) * 10) / 10;
  }

  let prefs = { threshold: 2.2, enabled: false, permission: 'unknown' };
  try {
    const saved = U.storage.get(KEY, null);
    if (saved && typeof saved === 'object') prefs = Object.assign(prefs, saved);
  } catch (e) {}
  prefs.threshold = clampThreshold(prefs.threshold);

  const supported = typeof window !== 'undefined' && typeof window.DeviceMotionEvent !== 'undefined';
  const state = {
    listening: false,
    simulating: false,
    permission: prefs.permission || 'unknown',
    reason: '',
    lastMag: 0,
    peak: 0,
    lastTriggerAt: 0,
    gravity: null,
    aboveCount: 0,
    lastAboveAt: 0,
    lastSampleAt: 0,
    speedKmh: null,
    speedAt: 0,
    lat: null,
    lng: null,
    accuracy: null,
    locAt: 0,
    gps: false,
    rotation: 0,
    lowRawSince: 0,
    freeFallMs: 0,
    freeFallEndedAt: 0,
    candidate: null
  };
  let watchId = null;

  const POSITION_STALE_MS = 30000;
  const savePrefs = () => { try { U.storage.set(KEY, prefs); } catch (e) {} };

  /* Listeners for raw samples (the Sensor lab). Purely local. */
  const sampleSubs = new Set();
  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    sampleSubs.add(fn);
    return () => sampleSubs.delete(fn);
  }
  const emitSample = (payload) => {
    sampleSubs.forEach((fn) => { try { fn(payload); } catch (e) {} });
  };
  const speedFresh = (now) => state.speedKmh != null && now - state.speedAt < SPEED_STALE_MS;
  const currentLocation = (now) =>
    state.lat != null && state.lng != null && now - state.locAt < POSITION_STALE_MS
      ? { lat: state.lat, lng: state.lng, accuracy: state.accuracy, at: state.locAt }
      : null;

  /* ---- Optional GPS speed (local only, never sent) ------------------ */
  function startGps() {
    if (watchId != null || !navigator.geolocation) return;
    try {
      watchId = navigator.geolocation.watchPosition((pos) => {
        state.gps = true;
        const c = pos.coords || {};
        if (typeof c.speed === 'number' && isFinite(c.speed) && c.speed >= 0) {
          state.speedKmh = c.speed * 3.6;
          state.speedAt = Date.now();
        }
        if (typeof c.latitude === 'number' && typeof c.longitude === 'number' &&
            isFinite(c.latitude) && isFinite(c.longitude)) {
          state.lat = c.latitude;
          state.lng = c.longitude;
          state.accuracy = typeof c.accuracy === 'number' && isFinite(c.accuracy) ? c.accuracy : null;
          state.locAt = Date.now();
        }
      }, (err) => {
        state.gps = false;
        state.reason = err && err.code === 1
          ? 'Location denied. Speed check off; stop-signature detection still works.'
          : 'Speed unavailable. Stop-signature detection still works.';
      }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 });
    } catch (e) {
      state.gps = false;
    }
  }

  function stopGps() {
    if (watchId != null && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(watchId); } catch (e) {}
    }
    watchId = null;
    state.gps = false;
    state.speedKmh = null;
    state.lat = null;
    state.lng = null;
    state.accuracy = null;
    state.locAt = 0;
  }

  /* ---- Detection ---------------------------------------------------- */
  function trigger(now, peak) {
    const cand = state.candidate;
    state.candidate = null;
    state.aboveCount = 0;
    if (!GL.store || GL.store.isBusy()) return;
    if (GL.modal && typeof GL.modal.isOpen === 'function' && GL.modal.isOpen()) return;

    const rot = cand && cand.rotationPeak ? Math.round(cand.rotationPeak) : null;
    const loc = currentLocation(now);
    const ok = GL.store.start('sensor', {
      label: 'Crash sensor (phone motion)',
      location: loc,
      firstLog: 'Impact of ' + peak.toFixed(1) + 'g' +
        (rot ? ' · rotation ' + rot + '°/s' : '') +
        ' followed by a stop signature. 20-second cancel window started.',
      extraLog: cand && cand.freeFall
        ? 'Free fall before impact: if this was a dropped phone, tap “I’m okay”.'
        : 'False alarm? Tap “I’m okay” — nothing reaches a hospital before the window closes.'
    });
    if (ok) {
      state.lastTriggerAt = now;
      state.reason = 'Crash signature confirmed. Cancel window running.';
      if (typeof GL.requestRender === 'function') GL.requestRender();
    }
  }

  function checkTrigger(dyn, now) {
    if (!state.listening && !state.simulating) return;
    if (now - state.lastTriggerAt < TRIGGER_COOLDOWN_MS) return;

    const threshold = prefs.threshold;
    if (dyn > threshold) {
      state.aboveCount = (now - state.lastAboveAt < 220) ? state.aboveCount + 1 : 1;
      state.lastAboveAt = now;
    } else {
      state.aboveCount = 0;
    }

    const speedNow = speedFresh(now) ? state.speedKmh : null;

    if (!state.candidate) {
      const strong = dyn > threshold * 1.5;
      if (dyn <= threshold || (!strong && state.aboveCount < 2)) return;
      // A known walking speed filters ordinary bumps, but a very strong hit
      // (rear-ended while stopped, low-speed fall) must still get through.
      if (speedNow != null && speedNow < WALK_SPEED_KMH && dyn < STRONG_IMPACT_G) {
        state.reason = 'Impact at walking speed ignored (' + Math.round(speedNow) + ' km/h).';
        return;
      }
      state.candidate = {
        at: now,
        peak: dyn,
        speedBefore: speedNow,
        quietSince: 0,
        rotationPeak: state.rotation,
        freeFall: state.freeFallEndedAt > 0 &&
          now - state.freeFallEndedAt < 400 &&
          state.freeFallMs >= 80
      };
      state.reason = 'Impact detected. Waiting for the vehicle to stop…';
      return;
    }

    const c = state.candidate;
    if (dyn > c.peak) c.peak = dyn;
    const since = now - c.at;
    if (since > IMPACT_WINDOW_MS) {
      state.candidate = null;
      state.reason = 'Impact without a stop signature ignored.';
      return;
    }

    /* Speed evidence beats everything when available: with a known speed
       before and after, a stop or a hard drop is required. Quiet alone must
       not confirm while the vehicle is clearly still moving. */
    if (speedNow != null && c.speedBefore != null) {
      const drop = c.speedBefore - speedNow;
      if (speedNow <= STOP_SPEED_KMH ||
          (c.speedBefore >= MIN_CRASH_SPEED_KMH && drop >= SPEED_DROP_KMH)) {
        trigger(now, c.peak);
      }
      return;
    }

    /* Stop evidence: sustained quiet after the impact. Moderate peaks with
       no GPS need a longer stillness, which filters potholes on smooth roads
       without delaying severe crashes. */
    const quietNeeded = c.peak >= STRONG_PEAK_G ? QUIET_MS : QUIET_LONG_MS;
    if (dyn < QUIET_G) {
      if (!c.quietSince) c.quietSince = now;
      if (now - c.quietSince >= quietNeeded) trigger(now, c.peak);
    } else {
      c.quietSince = 0;
    }
  }

  function handleDynamic(dx, dy, dz, now) {
    const dyn = Math.sqrt(dx * dx + dy * dy + dz * dz) / G0;
    state.lastMag = dyn;
    state.lastSampleAt = now;
    if (dyn > state.peak) state.peak = dyn;
    checkTrigger(dyn, now);
  }

  /** Feed one accelerometer sample (m/s², including gravity). */
  function handleSample(ax, ay, az, now) {
    if (![ax, ay, az].every((v) => Number.isFinite(Number(v)))) return;
    const at = now || Date.now();

    /* Free fall: the raw vector magnitude collapses toward 0g. This is the
       pre-impact stage used by fall-detection research; a dropped phone has
       it, a mounted phone in a crash does not. Kept as context, never a gate. */
    const rawMag = Math.sqrt(ax * ax + ay * ay + az * az) / G0;
    if (rawMag < 0.4) {
      if (!state.lowRawSince) state.lowRawSince = at;
    } else if (rawMag > 0.8 && state.lowRawSince) {
      state.freeFallMs = at - state.lowRawSince;
      state.freeFallEndedAt = at;
      state.lowRawSince = 0;
    }

    if (!state.gravity) state.gravity = [ax, ay, az];
    const g = state.gravity;
    const dx = ax - g[0], dy = ay - g[1], dz = az - g[2];
    const dynNow = Math.sqrt(dx * dx + dy * dy + dz * dz) / G0;
    // Freeze the gravity estimate during an impact. Otherwise the filter
    // absorbs ~8% of the spike per sample and a 2.5g hit fades below a 2.2g
    // threshold before the second sample.
    if (dynNow < GRAVITY_FREEZE_G) {
      const alpha = 0.08; // slow tracker: absorbs orientation, ignores jerks
      g[0] += (ax - g[0]) * alpha;
      g[1] += (ay - g[1]) * alpha;
      g[2] += (az - g[2]) * alpha;
    }
    emitSample({ t: at, x: ax, y: ay, z: az, rotation: state.rotation });
    handleDynamic(dx, dy, dz, at);
  }

  /** Feed one rotation-rate sample (deg/s) from DeviceMotion. */
  function handleRotation(alpha, beta, gamma, now) {
    const a = Number(alpha) || 0, b = Number(beta) || 0, c = Number(gamma) || 0;
    const mag = Math.sqrt(a * a + b * b + c * c);
    state.rotation = mag;
    if (state.candidate && mag > state.candidate.rotationPeak) {
      state.candidate.rotationPeak = mag;
    }
    return now;
  }

  /** Some browsers only expose the gravity-free acceleration. */
  function handleLinear(ax, ay, az, now) {
    if (![ax, ay, az].every((v) => Number.isFinite(Number(v)))) return;
    const at = now || Date.now();
    emitSample({ t: at, x: ax, y: ay, z: az, rotation: state.rotation });
    handleDynamic(ax, ay, az, at);
  }

  const onMotion = (event) => {
    const rot = event.rotationRate;
    if (rot) handleRotation(rot.alpha, rot.beta, rot.gamma, Date.now());
    const withGravity = event.accelerationIncludingGravity;
    if (withGravity && [withGravity.x, withGravity.y, withGravity.z].some((v) => v != null)) {
      handleSample(Number(withGravity.x) || 0, Number(withGravity.y) || 0, Number(withGravity.z) || 0, Date.now());
      return;
    }
    const linear = event.acceleration;
    if (linear && [linear.x, linear.y, linear.z].some((v) => v != null)) {
      handleLinear(Number(linear.x) || 0, Number(linear.y) || 0, Number(linear.z) || 0, Date.now());
    }
  };

  function startListening() {
    if (state.listening) return true;
    if (!supported) {
      state.reason = 'This browser/device does not expose motion sensors. Use a phone browser over HTTPS (hosted link), or Simulate jerk.';
      return false;
    }
    try {
      window.addEventListener('devicemotion', onMotion);
    } catch (e) {
      state.reason = 'Could not attach the motion listener: ' + (e && e.message ? e.message : e);
      return false;
    }
    state.listening = true;
    state.reason = '';
    state.peak = 0;
    state.candidate = null;
    state.gravity = null;
    prefs.enabled = true;
    savePrefs();
    return true;
  }

  async function enable() {
    if (!supported) {
      state.reason = 'This browser/device does not expose motion sensors. Use a phone browser over HTTPS (hosted link), or Simulate jerk.';
      return { ok: false, reason: state.reason };
    }
    if (typeof window.isSecureContext === 'boolean' && !window.isSecureContext) {
      state.reason = 'Motion sensors need HTTPS (or localhost). Host the app, then enable.';
      return { ok: false, reason: state.reason };
    }
    // Safari (iOS) requires permission from a user gesture — Enable is a click.
    if (typeof window.DeviceMotionEvent.requestPermission === 'function') {
      try {
        const result = await window.DeviceMotionEvent.requestPermission();
        state.permission = result;
        prefs.permission = result;
        if (result !== 'granted') {
          state.reason = 'Motion permission was not granted. On iPhone: Settings → Safari → Motion & Orientation Access.';
          savePrefs();
          return { ok: false, reason: state.reason };
        }
      } catch (err) {
        state.permission = 'denied';
        prefs.permission = 'denied';
        state.reason = 'Motion permission request failed: ' + (err && err.message ? err.message : err);
        savePrefs();
        return { ok: false, reason: state.reason };
      }
    } else {
      state.permission = 'granted';
      prefs.permission = 'granted';
    }
    const started = startListening();
    if (started) startGps();
    savePrefs();
    return started ? { ok: true } : { ok: false, reason: state.reason };
  }

  function disable() {
    try { window.removeEventListener('devicemotion', onMotion); } catch (e) {}
    stopGps();
    state.listening = false;
    state.candidate = null;
    state.reason = '';
    prefs.enabled = false;
    savePrefs();
    updateHUD();
  }

  /** Resume a previously-enabled sensor without a gesture (permission persists). */
  function resumeIfEnabled() {
    if (!prefs.enabled || state.listening) return false;
    if (typeof window.DeviceMotionEvent !== 'undefined' &&
        typeof window.DeviceMotionEvent.requestPermission === 'function' &&
        prefs.permission !== 'granted') {
      return false; // iOS: wait for the Enable tap
    }
    const started = startListening();
    if (started) startGps();
    return started;
  }

  /**
   * Feed synthetic samples through the exact detection path (desktop test):
   * baseline → impact spike → settling → sustained quiet.
   * gForce = dynamic g of the jerk (3.6 default ≈ hard shake in hand).
   */
  function simulateCrash(gForce) {
    const dyn = Math.min(8, Math.max(0.5, Number(gForce) || 3.6));
    const now = Date.now();
    const savedSpeed = state.speedKmh;
    const savedSpeedAt = state.speedAt;
    state.simulating = true;
    state.candidate = null;
    state.lastTriggerAt = 0;
    state.gravity = null;
    // The synthetic run must not inherit a live GPS speed: with a known
    // steady speed the detector correctly refuses to confirm on quiet alone.
    state.speedKmh = null;
    state.speedAt = 0;
    try {
      for (let i = 0; i < 5; i++) handleSample(0, 0, G0, now + i * 16);
      const spike = G0 * (1 + dyn);
      for (let i = 0; i < 3; i++) handleSample(0, 0, spike, now + 80 + i * 16);
      for (let i = 0; i < 90; i++) handleSample(0, 0, G0, now + 160 + i * 16);
      for (let i = 0; i < 70; i++) handleSample(0, 0, G0, now + 1600 + i * 20);
    } finally {
      state.simulating = false;
      state.speedKmh = savedSpeed;
      state.speedAt = savedSpeedAt;
    }
    updateHUD();
    return Boolean(state.lastTriggerAt && Date.now() - state.lastTriggerAt < 2000);
  }

  /**
   * Feed an impact followed by continued shaking (no stop signature).
   * The detector must ignore it; used by the panel's "Shake test" button.
   */
  function simulateShake() {
    const now = Date.now();
    const savedSpeed = state.speedKmh;
    const savedSpeedAt = state.speedAt;
    state.simulating = true;
    state.candidate = null;
    state.lastTriggerAt = 0;
    state.gravity = null;
    state.speedKmh = null;
    state.speedAt = 0;
    try {
      for (let i = 0; i < 5; i++) handleSample(0, 0, G0, now + i * 16);
      const spike = G0 * (1 + 3.6);
      for (let i = 0; i < 3; i++) handleSample(0, 0, spike, now + 80 + i * 16);
      for (let i = 0; i < 320; i++) handleSample(0, 0, G0 * (i % 2 ? 3.6 : 0.4), now + 160 + i * 16);
    } finally {
      state.simulating = false;
      state.speedKmh = savedSpeed;
      state.speedAt = savedSpeedAt;
    }
    updateHUD();
    return Boolean(state.lastTriggerAt && Date.now() - state.lastTriggerAt < 2000);
  }

  function setThreshold(value) {
    prefs.threshold = clampThreshold(value);
    savePrefs();
    return prefs.threshold;
  }

  /** Test hook: set the GPS speed with an explicit timestamp (CSV replay). */
  function setSpeedForTest(kmh, now) {
    state.speedKmh = kmh == null ? null : Number(kmh);
    state.speedAt = now || Date.now();
  }

  /** Test hook: clear detection state between synthetic runs. */
  function reset() {
    state.candidate = null;
    state.aboveCount = 0;
    state.lastAboveAt = 0;
    state.lastTriggerAt = 0;
    state.gravity = null;
    state.peak = 0;
    state.lastMag = 0;
    state.reason = '';
    state.rotation = 0;
    state.lowRawSince = 0;
    state.freeFallMs = 0;
    state.freeFallEndedAt = 0;
  }

  function status() {
    const now = Date.now();
    return {
      supported,
      listening: state.listening,
      permission: state.permission,
      threshold: prefs.threshold,
      lastMag: state.lastMag,
      peak: state.peak,
      lastTriggerAt: state.lastTriggerAt,
      lastSampleAt: state.lastSampleAt,
      speedKmh: speedFresh(now) ? state.speedKmh : null,
      location: currentLocation(now),
      gps: state.gps,
      rotation: state.rotation,
      candidate: Boolean(state.candidate),
      reason: state.reason
    };
  }

  /** Cheap DOM readout refreshed by the app's 250ms live tick. */
  function updateHUD() {
    const magNode = document.querySelector('[data-sensor-mag]');
    if (magNode) magNode.textContent = state.lastMag.toFixed(2) + 'g';
    const bar = document.querySelector('[data-sensor-bar]');
    if (bar) bar.style.width = Math.min(100, (state.lastMag / 5) * 100) + '%';
    const peak = document.querySelector('[data-sensor-peak]');
    if (peak) peak.textContent = state.peak.toFixed(2) + 'g';
    const speed = document.querySelector('[data-sensor-speed]');
    if (speed) speed.textContent = speedFresh(Date.now()) ? Math.round(state.speedKmh) + ' km/h' : '—';
    const tag = document.querySelector('[data-sensor-state]');
    if (tag) tag.textContent = state.listening ? 'Listening' : supported ? 'Ready' : 'Unavailable';
    const note = document.querySelector('[data-sensor-note]');
    if (note) {
      const sent = (GL.backend && GL.backend.mode === 'supabase')
        ? 'Impact + stop detected. Drill data, including location and names, goes to a shared demo database.'
        : 'Impact + stop detected on this device. No data is sent anywhere.';
      note.textContent = state.reason || sent;
    }
  }

  GL.sensor = {
    enable,
    disable,
    resumeIfEnabled,
    simulateCrash,
    simulateShake,
    setThreshold,
    status,
    updateHUD,
    subscribe,
    _handleSample: handleSample,
    _handleRotation: handleRotation,
    _setSpeed: setSpeedForTest,
    _reset: reset
  };
})(window.GL = window.GL || {});
