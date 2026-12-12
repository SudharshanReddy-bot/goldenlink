/* GoldenLink — Sensor lab: record up to 60s, show peak + stop detection, export CSV */
(function (GL) {
  'use strict';
  const U = GL.util;
  const { esc, icon } = U;
  const G = 9.80665;
  const MAX_MS = 60000;

  const lab = {
    recording: false,
    samples: [],
    startedAt: 0,
    stoppedAt: 0,
    peak: 0,
    peakAt: 0,
    stopAt: null,
    sampleOnly: false,
    unsubscribe: null,
    timer: null
  };

  const duration = () => {
    if (!lab.startedAt) return 0;
    const end = lab.recording ? Date.now() : (lab.stoppedAt || Date.now());
    return Math.min(MAX_MS, Math.max(0, end - lab.startedAt)) / 1000;
  };

  /* Offline mirror of the detector: gravity filter, peak, then 1.5s of quiet. */
  const analyse = () => {
    let gravity = null;
    let peak = 0, peakAt = 0, quietSince = 0, stopAt = null;
    lab.samples.forEach((s) => {
      if (!gravity) gravity = [s.x, s.y, s.z];
      const dx = s.x - gravity[0], dy = s.y - gravity[1], dz = s.z - gravity[2];
      const dyn = Math.sqrt(dx * dx + dy * dy + dz * dz) / G;
      if (dyn > peak) {
        peak = dyn;
        peakAt = s.t;
        quietSince = 0;
      } else if (peak >= 2.2 && dyn < 0.32) {
        if (!quietSince) quietSince = s.t;
        if (!stopAt && s.t - quietSince >= 1500) stopAt = s.t;
      } else if (dyn >= 0.32) {
        quietSince = 0;
      }
      if (dyn < 1.5) {
        gravity[0] += dx * 0.08;
        gravity[1] += dy * 0.08;
        gravity[2] += dz * 0.08;
      }
    });
    lab.peak = peak;
    lab.peakAt = peakAt;
    lab.stopAt = stopAt;
  };

  const updateHUD = () => {
    const set = (sel, text) => { const n = document.querySelector(sel); if (n) n.textContent = text; };
    set('[data-lab-count]', String(lab.samples.length));
    set('[data-lab-duration]', duration().toFixed(1) + 's');
    set('[data-lab-peak]', lab.peak.toFixed(2) + 'g');
    set('[data-lab-stop]', lab.stopAt ? 'stop detected' : 'not detected');
    set('[data-lab-source]', lab.sampleOnly ? 'sample recording' : lab.samples.length ? 'this device' : 'nothing recorded');
    const start = document.querySelector('[data-action="lab-start"]');
    if (start) start.disabled = lab.recording;
    const stop = document.querySelector('[data-action="lab-stop"]');
    if (stop) stop.disabled = !lab.recording;
  };

  const tick = () => {
    if (!document.querySelector('[data-lab-root]')) { stop(true); return; }
    if (lab.recording && Date.now() - lab.startedAt >= MAX_MS) { stop(); return; }
    updateHUD();
  };

  const stop = (silent) => {
    if (!lab.recording) return;
    lab.recording = false;
    lab.stoppedAt = Date.now();
    if (lab.unsubscribe) { lab.unsubscribe(); lab.unsubscribe = null; }
    if (lab.timer) { clearInterval(lab.timer); lab.timer = null; }
    analyse();
    if (!silent) {
      GL.toast(
        lab.samples.length
          ? `${lab.samples.length} samples. Peak ${lab.peak.toFixed(2)}g${lab.stopAt ? ', stop detected.' : ', no stop.'}`
          : 'Nothing recorded — no motion samples arrived. Use the sample recording on a laptop.',
        { type: lab.samples.length ? 'success' : 'warning', title: 'Recording stopped' }
      );
      GL.render();
    }
  };

  const start = async () => {
    if (lab.recording) return;
    lab.samples = [];
    lab.startedAt = Date.now();
    lab.stoppedAt = 0;
    lab.peak = 0;
    lab.peakAt = 0;
    lab.stopAt = null;
    lab.sampleOnly = false;
    if (!GL.sensor) {
      GL.toast('The sensor module is not loaded.', { type: 'error' });
      return;
    }
    const result = await GL.sensor.enable();
    if (!result.ok) {
      GL.toast(result.reason || 'Motion sensor unavailable.', { type: 'warning', title: 'Cannot record' });
      return;
    }
    lab.unsubscribe = GL.sensor.subscribe((s) => {
      if (!lab.recording) return;
      lab.samples.push(s);
    });
    lab.recording = true;
    if (lab.timer) clearInterval(lab.timer);
    lab.timer = setInterval(tick, 250);
    GL.render();
  };

  /* A labelled synthetic 60s ride with one crash and a stop (laptop demo). */
  const loadSample = () => {
    if (lab.recording) stop(true);
    const now = Date.now();
    const samples = [];
    for (let i = 0; i < 3000; i++) {
      const sec = (i * 20) / 1000;
      let z = G + 0.18 * Math.sin(sec * 23) + 0.1 * Math.sin(sec * 61);
      if (sec >= 20 && sec < 20.08) z = G * (1 + 4.2);
      else if (sec >= 20.08 && sec < 22) z = G + 0.05 * Math.sin(sec * 11);
      else if (sec >= 22) z = G + 1.1 * Math.sin(sec * 31);
      samples.push({ t: now + i * 20, x: 0.2 * Math.sin(sec * 7), y: 0.2 * Math.cos(sec * 5), z, rotation: 0 });
    }
    lab.samples = samples;
    lab.startedAt = now;
    lab.stoppedAt = now + MAX_MS;
    lab.sampleOnly = true;
    analyse();
    GL.render();
  };

  const exportCSV = () => {
    if (!lab.samples.length) {
      GL.toast('Record something first, or load the sample recording.', { type: 'warning' });
      return;
    }
    const rows = [
      ['time_ms', 'x_ms2', 'y_ms2', 'z_ms2', 'rotation_deg_s', 'source'],
      ...lab.samples.map((s) => [
        Math.round(s.t - lab.startedAt),
        s.x.toFixed(3),
        s.y.toFixed(3),
        s.z.toFixed(3),
        (s.rotation || 0).toFixed(1),
        lab.sampleOnly ? 'sample' : 'device'
      ])
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    U.downloadFile('goldenlink-sensor-lab.csv', csv, 'text/csv;charset=utf-8');
    GL.toast('CSV exported. Replay it with py tests/sensor_test.py --replay <file>.', { type: 'success' });
  };

  const render = () => `
    <div class="view view--lab" data-lab-root>
      <div class="page-heading">
        <div>
          <p class="eyebrow"><span class="dot dot--live"></span> Prepare · sensing</p>
          <h1>Record it. Then trust it.</h1>
          <p>Record up to 60 seconds of real phone motion, see the peak and whether a stop was detected, and export a CSV you can replay in the regression test.</p>
        </div>
        <div class="page-heading__meta"><span class="mono demo-date">SAMPLE + DEVICE · NOTHING UPLOADED</span></div>
      </div>

      <section class="card lab-card">
        <div class="section-head section-head--compact">
          <div><p class="eyebrow">Recorder</p><h2>${lab.recording ? 'Recording…' : lab.samples.length ? 'Recording ready' : 'Nothing recorded yet.'}</h2></div>
          <span class="tag ${lab.recording ? 'tag--green' : ''}">${lab.recording ? 'live' : esc(lab.sampleOnly ? 'sample' : 'idle')}</span>
        </div>
        <div class="lab-grid">
          <div class="lab-stat"><span>Samples</span><b data-lab-count>${lab.samples.length}</b></div>
          <div class="lab-stat"><span>Duration</span><b data-lab-duration>${duration().toFixed(1)}s</b></div>
          <div class="lab-stat"><span>Peak</span><b data-lab-peak>${lab.peak.toFixed(2)}g</b></div>
          <div class="lab-stat"><span>Stop signature</span><b data-lab-stop>${lab.stopAt ? 'stop detected' : 'not detected'}</b></div>
          <div class="lab-stat"><span>Source</span><b data-lab-source>${lab.sampleOnly ? 'sample recording' : lab.samples.length ? 'this device' : 'nothing recorded'}</b></div>
        </div>
        <div class="lab-actions">
          <button class="btn btn--primary btn--tiny" type="button" data-action="lab-start" ${lab.recording ? 'disabled' : ''}>${icon('play')} Record 60s</button>
          <button class="btn btn--ghost btn--tiny" type="button" data-action="lab-stop" ${lab.recording ? '' : 'disabled'}>${icon('x')} Stop</button>
          <button class="btn btn--ghost btn--tiny" type="button" data-action="lab-sample">${icon('sparkle')} Load sample recording</button>
          <button class="btn btn--ghost btn--tiny" type="button" data-action="lab-export">${icon('download')} Export CSV</button>
        </div>
        <p class="lab-note">${icon('info')} Device recording uses the real accelerometer while this page is open. The sample recording is synthetic and labelled <b>sample</b> in the CSV. Nothing is uploaded. Not a certified crash detector.</p>
      </section>
    </div>`;

  Object.assign(GL.actions, {
    'lab-start': () => { start(); },
    'lab-stop': () => stop(),
    'lab-sample': () => loadSample(),
    'lab-export': () => exportCSV()
  });

  GL.views = GL.views || {};
  GL.views.lab = { render };
})(window.GL = window.GL || {});
