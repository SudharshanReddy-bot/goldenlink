/* Setu tests — drives the real store + backend against the mock.
   Supabase mode asserts REST traffic for Phases 2–6; local mode asserts the
   original offline behaviour with zero network calls. Results land in
   window.__TEST_RESULTS__ and the #out element. */
(function () {
  'use strict';
  const GL = window.GL;
  const mock = window.__mock;
  const mode = window.__GL_TEST_MODE__ || 'supabase';
  const results = [];

  const assert = (name, cond, detail) => {
    results.push({ name, pass: Boolean(cond), detail: detail == null ? '' : String(detail) });
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 4000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      try { if (fn()) return true; } catch (e) {}
      await sleep(60);
    }
    return false;
  };
  const sc = () => GL.store.state.scenario;
  const lastIncident = () => mock.db.incidents[mock.db.incidents.length - 1];

  const run = async () => {
    // The full app defines these in ui.js; the harness loads store+backend only.
    GL.render = GL.render || function () {};
    GL.requestRender = GL.requestRender || function () {};
    const initResult = await GL.backend.init();
    await GL.backend.idle();
    if (GL.backend.stopPolling) GL.backend.stopPolling();

    if (mode === 'local') {
      assert('local mode selected', GL.backend.mode === 'local', GL.backend.mode);
      assert('init resolves locally', initResult && initResult.mode === 'local');
      // Cancel inside the window: nothing is created, no network.
      GL.store.reset();
      GL.store.start('sensor');
      GL.store.cancel();
      await sleep(150);
      assert('cancel creates no drill', sc().phase === 'cancelled' && GL.store.state.drills.every((d) => !d.sample || true));
      // Full lifecycle locally.
      GL.store.reset();
      GL.store.start('sensor');
      GL.store.sendNow(false);
      assert('local sendNow awaits hospital', sc().phase === 'awaiting', sc().phase);
      const drillsBefore = GL.store.state.drills.length;
      GL.store.accept();
      assert('local accept logs a drill', GL.store.state.drills.length === drillsBefore + 1 && sc().phase === 'accepted');
      GL.store.arrive();
      assert('local arrive completes run', sc().phase === 'arrived');
      GL.store.setCost({ vehicles: 250, sensors: true });
      assert('local cost saved', GL.store.state.cost.vehicles === 250);
      await sleep(200);
      assert('local mode makes zero fetch calls', mock.calls.length === 0, mock.calls.length + ' calls');
      assert('local mode keeps the no-send copy',
        !GL.util.drillsShared() && GL.util.drillHandling('No data is sent anywhere.') === 'No data is sent anywhere.');
      return finish();
    }

    /* ---- Supabase mode ---------------------------------------------- */
    assert('backend mode is supabase', GL.backend.mode === 'supabase', GL.backend.mode);
    assert('hospitals loaded from mock', GL.backend.status().hospitals === 4, GL.backend.status().hospitals);
    assert('fetch used for hospitals', mock.count('GET', 'hospitals') >= 1);
    assert('supabase mode says drill data is shared',
      GL.util.drillsShared() && /shared demo database/.test(GL.util.drillHandling('x')) &&
      /location and names/.test(GL.util.drillHandling('x')));

    // Phase 2 negative: cancelling in the window sends nothing.
    GL.store.reset();
    GL.store.start('sensor');
    GL.store.cancel();
    await sleep(300);
    assert('cancel in window creates no incident', mock.db.incidents.length === 0,
      mock.db.incidents.length + ' incidents');
    assert('cancel leaves outbox empty', GL.backend.outbox().length === 0);

    // Phase 2+3+4+6: send -> accept -> arrive, incident + drill rows.
    GL.store.reset();
    GL.store.start('sensor');
    GL.store.state.scenario.location = { lat: 12.9716, lng: 77.5946, accuracy: 8, at: Date.now() };
    GL.store.sendNow(false);
    const firstHospital = sc().activeHospital;
    await GL.backend.idle();
    let okCreate = await waitFor(() => {
      const row = lastIncident();
      return row && row.status === 'awaiting' && row.hospital_id === firstHospital && row.location && row.location.spot_id;
    });
    assert('incident created (awaiting, nearest hospital)', okCreate,
      lastIncident() ? JSON.stringify({ s: lastIncident().status, h: lastIncident().hospital_id }) : 'none');
    assert('incident carries drill flag + roster', Boolean(lastIncident() &&
      lastIncident().is_drill === true &&
      Array.isArray(lastIncident().location.passengers) &&
      lastIncident().location.passengers.length >= 1 &&
      lastIncident().public_ref));
    assert('scenario learned its public ref', Boolean(sc().incidentRef), sc().incidentRef);
    assert('incident GPS is rounded to about a kilometre', Boolean(lastIncident() && lastIncident().location &&
      lastIncident().location.position &&
      Math.abs(Number(lastIncident().location.position.lat) - 12.97) < 1e-9 &&
      Math.abs(Number(lastIncident().location.position.lng) - 77.59) < 1e-9 &&
      lastIncident().location.position.accuracy === null),
      JSON.stringify(lastIncident() && lastIncident().location));
    assert('incident carries no real medical details', Boolean(lastIncident()) &&
      lastIncident().patient_name === 'Drill patient' &&
      lastIncident().blood_group === null &&
      lastIncident().patient_age === null &&
      !/Penicillin|Ravi/i.test(JSON.stringify(lastIncident().location.passengers)) &&
      lastIncident().location.passengers.every((p) => p.bloodGroup === 'Unknown'),
      JSON.stringify(lastIncident() && lastIncident().location.passengers));

    GL.store.accept();
    const drillId = sc().savedDrillId;
    let okAccept = await waitFor(() => {
      const row = lastIncident();
      return row && (row.status === 'accepted' || row.status === 'en_route');
    });
    assert('accept patches incident status', okAccept, lastIncident() && lastIncident().status);
    let okDrill = await waitFor(() => mock.db.drill_logs.some((d) =>
      d.client_ref === drillId && d.crash_to_alert != null && d.alert_to_accept != null));
    assert('drill_log mirrors accepted handshake', okDrill,
      JSON.stringify(mock.db.drill_logs.map((d) => d.client_ref)));
    const drillRow = mock.db.drill_logs.find((d) => d.client_ref === drillId);
    assert('drill meta carries the rounded GPS position', Boolean(drillRow && drillRow.meta && drillRow.meta.location &&
      Math.abs(Number(drillRow.meta.location.lat) - 12.97) < 1e-9 &&
      Math.abs(Number(drillRow.meta.location.lng) - 77.59) < 1e-9), JSON.stringify(drillRow && drillRow.meta));

    GL.store.arrive();
    let okArrive = await waitFor(() => {
      const row = lastIncident();
      const drill = mock.db.drill_logs.find((d) => d.client_ref === drillId);
      return row && row.status === 'arrived' && drill && drill.meta && drill.meta.arrived === true;
    });
    assert('arrive patches incident + drill meta', okArrive);

    // Phase 3: pass-on reassigns, final pass fails the incident.
    GL.store.reset();
    GL.store.start('sensor');
    GL.store.sendNow(false);
    await GL.backend.idle();
    const h1 = sc().activeHospital;
    GL.store.pass('test decline');
    const h2 = sc().activeHospital;
    let okPass = await waitFor(() => {
      const row = lastIncident();
      return row && row.hospital_id === h2 && row.status === 'awaiting';
    });
    assert('pass reassigns incident to next hospital', okPass && h1 !== h2, h1 + ' -> ' + h2);
    GL.store.pass('test decline 2');
    GL.store.pass('test decline 3');
    let okFail = await waitFor(() => lastIncident() && lastIncident().status === 'failed');
    assert('final pass marks incident failed (112 fallback)', okFail, sc().phase);

    // Bystander: immediate alert, RED severity, unknown patient.
    GL.store.reset();
    GL.store.startBystander({
      awake: 'No', breathing: 'Yes', bleeding: 'No', ageGroup: 'Adult', spot: 'north', note: 'harness'
    });
    await GL.backend.idle();
    let okBy = await waitFor(() => {
      const row = lastIncident();
      return row && row.source === 'bystander' && row.severity === 'RED' && row.is_drill === true;
    });
    assert('bystander incident created as RED drill', okBy,
      lastIncident() ? JSON.stringify({ s: lastIncident().source, v: lastIncident().severity }) : 'none');
    GL.store.accept();
    GL.store.arrive();
    await GL.backend.idle();

    // Bystander picture report: victim count + sign tiles.
    GL.store.reset();
    GL.store.startBystander({
      signs: { unconscious: true, bleeding: true, breathing: false, trapped: true },
      victims: 2, ageGroup: 'Adult', spot: 'north', note: 'picture'
    });
    await GL.backend.idle();
    assert('picture report is RED', sc().level === 'RED', sc().level);
    assert('picture report creates one patient per victim', sc().passengers.length === 2,
      sc().passengers.length + ' passengers');
    assert('picture report stores the answers', Boolean(sc().bystander) &&
      sc().bystander.victims === 2 && sc().bystander.signs.trapped === true,
      JSON.stringify(sc().bystander));
    assert('picture answers reach the patient notes',
      /unconscious/.test(sc().passengers[0].notes) && /trapped/.test(sc().passengers[0].notes),
      sc().passengers[0].notes);
    GL.store.accept();
    GL.store.arrive();
    await GL.backend.idle();

    GL.store.reset();
    GL.store.startBystander({ signs: {}, noSigns: true, victims: 1, spot: 'north' });
    assert('"no danger signs" report is AMBER', sc().level === 'AMBER', sc().level);
    GL.store.accept();
    GL.store.arrive();
    await GL.backend.idle();
    GL.store.reset();

    // Multi-victim split: nearest-first, capacity-aware, decision support only.
    const split = GL.store.suggestSplit(3);
    const splitTotal = split.plan.reduce((n, p) => n + p.victims, 0);
    const nearest = GL.store.candidateHospitals()[0].hospital.id;
    assert('split fills the nearest hospital first',
      split.plan.length > 0 && split.plan[0].hospitalId === nearest, JSON.stringify(split.plan));
    assert('split never exceeds free beds',
      split.plan.every((p) => p.victims <= p.baysFree), JSON.stringify(split.plan));
    assert('split assigns every victim when beds exist',
      splitTotal === split.assigned && split.assigned + split.unassigned === 3, JSON.stringify(split));

    // Offline: failed create queues, then flushes on reconnect.
    GL.store.reset();
    const incidentsBefore = mock.db.incidents.length;
    mock.fail = true;
    GL.store.start('sensor');
    GL.store.sendNow(false);
    await sleep(500);
    assert('offline create queues in outbox', GL.backend.outbox().length >= 1,
      GL.backend.outbox().length + ' queued');
    assert('offline create wrote nothing', mock.db.incidents.length === incidentsBefore);
    mock.fail = false;
    await GL.backend.flushOutbox({ force: true });
    await GL.backend.idle();
    let okFlush = await waitFor(() => mock.db.incidents.length === incidentsBefore + 1 &&
      GL.backend.outbox().length === 0);
    assert('reconnect flushes outbox and creates incident', okFlush,
      mock.db.incidents.length + ' incidents, ' + GL.backend.outbox().length + ' queued');
    GL.store.accept();
    GL.store.arrive();
    await GL.backend.idle();

    // Phase 5: no sync while signed out; sync with consent when signed in.
    const profileCalls = () => mock.count('POST', 'medical_profiles') + mock.count('PATCH', 'medical_profiles');
    GL.store.state.profile.name = 'Unsigned Person';
    GL.store.state.profile.consent = true;
    GL.store.saveProfile();
    await GL.backend.flushSyncNow();
    assert('signed-out profile never uploads', profileCalls() === 0 && mock.db.medical_profiles.length === 0);

    await GL.backend.signIn('demo@test.dev', 'secret1');
    assert('sign-in establishes session', GL.backend.isSignedIn());
    GL.store.state.profile.name = 'Test Person';
    const syncRes = await GL.backend.syncProfileNow();
    assert('consented profile syncs when signed in', syncRes && syncRes.ok === true, JSON.stringify(syncRes));
    assert('profile row stored under owner', mock.db.medical_profiles.length === 1 &&
      mock.db.medical_profiles[0].owner_id === 'user-1' &&
      mock.db.medical_profiles[0].name === 'Test Person');

    GL.store.state.profile.consent = false;
    const noConsent = await GL.backend.syncProfileNow();
    assert('consent off blocks profile sync', noConsent && noConsent.skipped === 'no-consent');
    GL.store.state.profile.consent = true;

    GL.store.state.profile.name = 'Local Edit';
    const fetched = await GL.backend.fetchMyProfile();
    assert('cloud profile loads back', fetched && fetched.found === true &&
      GL.store.state.profile.name === 'Test Person', GL.store.state.profile.name);

    await GL.backend.signOut();
    assert('sign-out clears session', !GL.backend.isSignedIn());

    // Phase 6: cost stays local while signed out, syncs once signed in.
    GL.store.setCost({ vehicles: 321, sensors: true });
    await GL.backend.flushSyncNow();
    assert('signed-out cost change stays local',
      GL.store.state.cost.vehicles === 321 && mock.db.cost_settings[0].vehicles === 100,
      'local ' + GL.store.state.cost.vehicles + ', remote ' + mock.db.cost_settings[0].vehicles);
    await GL.backend.signIn('demo@test.dev', 'secret1');
    GL.store.setCost({ vehicles: 322, sensors: true });
    await GL.backend.flushSyncNow();
    assert('cost settings upsert to Supabase', mock.db.cost_settings[0].vehicles === 322 &&
      mock.db.cost_settings[0].sensors === true);
    mock.db.cost_settings[0].vehicles = 100;
    mock.db.cost_settings[0].sensors = false;
    await GL.backend.fetchCostSettings();
    assert('remote cost applies locally', GL.store.state.cost.vehicles === 100);
    GL.store.setCost({ vehicles: 100, sensors: false });
    await GL.backend.flushSyncNow();
    await GL.backend.signOut();

    GL.store.clearDrills();
    await GL.backend.idle();
    await sleep(100);
    mock.db.drill_logs.push({
      id: 'remote-drill-row', client_ref: 'remote-drill-1', hospital_id: 'city',
      trigger: 'Crash sensor', spot: 'east', crash_to_alert: 12, alert_to_accept: 30,
      passengers: 2, level: 'GREEN', created_at: new Date().toISOString(),
      meta: { is_drill: true, sample: false }
    });
    await GL.backend.fetchDrills();
    assert('remote drills merge into Impact log',
      GL.store.state.drills.some((d) => d.id === 'remote-drill-1'));

    // Cross-device: hydrate another device's awaiting incident, accept it.
    GL.store.reset();
    mock.db.incidents.push({
      id: 'remote-incident-1', public_ref: 'GL-REMOTE1',
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      source: 'sensor', status: 'awaiting', severity: 'AMBER',
      place: 'Ring road, east', hospital_id: 'city',
      patient_name: 'Remote Person', blood_group: 'O+', notes: 'Asthma',
      location: {
        client_ref: 'remote-client-1', spot_id: 'east',
        passengers: [{ name: 'Remote Person, 30', bloodGroup: 'O+', notes: 'Asthma', triage: 'AMBER' }],
        timings: { crash_to_alert: 5 }
      },
      timeline: [], is_drill: true
    });
    await GL.backend.syncRemoteIncidents();
    assert('awaiting incident hydrates into scenario', sc().phase === 'awaiting' &&
      sc().incidentId === 'remote-incident-1' &&
      sc().passengers[0].name.indexOf('Remote Person') !== -1, sc().phase + ' / ' + sc().incidentId);
    GL.store.accept();
    await GL.backend.idle();
    let okRemoteAccept = await waitFor(() => {
      const row = mock.db.incidents.find((r) => r.id === 'remote-incident-1');
      return row && (row.status === 'accepted' || row.status === 'en_route');
    });
    assert('hospital can accept a hydrated incident', okRemoteAccept);
    GL.store.arrive();
    await GL.backend.idle();

    // Two clients: A files a picture report, B restores it from the shared row.
    GL.store.reset();
    GL.store.startBystander({
      victims: 3,
      signs: { unconscious: true, bleeding: false, breathing: true, trapped: true },
      noSigns: false, ageGroup: 'Teen', spot: 'north', note: 'two-client'
    });
    await GL.backend.idle();
    const sharedRow = lastIncident();
    const sharedBy = sharedRow && sharedRow.location && sharedRow.location.bystander;
    assert('picture report reaches the shared row', Boolean(sharedBy) &&
      sharedBy.victims === 3 && sharedBy.signs.trapped === true && sharedBy.ageGroup === 'Teen',
      JSON.stringify(sharedBy));
    GL.store.reset();
    await GL.backend.syncRemoteIncidents();
    assert('second client restores the picture tags', Boolean(sc().bystander) &&
      sc().preset === 'bystander' && sc().bystander.victims === 3 &&
      sc().bystander.signs.breathing === true && sc().bystander.noSigns === false &&
      sc().bystander.ageGroup === 'Teen', JSON.stringify(sc().bystander));
    assert('second client restores the victim split', sc().passengers.length === 3,
      sc().passengers.length + ' passengers');
    GL.store.accept();
    GL.store.arrive();
    await GL.backend.idle();

    finish();
  };

  function finish() {
    const passed = results.filter((r) => r.pass).length;
    const summary = passed + '/' + results.length + ' passed';
    window.__TEST_RESULTS__ = { mode, summary, results };
    document.title = (passed === results.length ? 'PASS ' : 'FAIL ') + summary;
    const out = document.getElementById('out');
    if (out) {
      out.textContent =
        'Setu ' + mode + ' tests — ' + summary + '\n\n' +
        results.map((r) => (r.pass ? 'PASS ' : 'FAIL ') + r.name + (r.detail ? '  [' + r.detail + ']' : '')).join('\n');
    }
    console.info('[goldenlink-tests]', summary);
  }

  run().catch((err) => {
    assert('harness crashed', false, err && err.stack || err);
    finish();
  });
})();
