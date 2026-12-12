/* Setu — hospital operations */
(function (GL) {
  'use strict';
  const U = GL.util;
  const D = GL.data;
  const { esc, icon, fmtNumber } = U;

  const kpiCard = ({ iconName, label, value, unit, sub, tone = '' }) => `
    <div class="kpi ${tone ? 'kpi--' + tone : ''}">
      <span class="kpi__icon">${icon(iconName)}</span>
      <div class="kpi__body">
        <span>${esc(label)}</span>
        <p><b>${value}</b>${unit ? `<small>${esc(unit)}</small>` : ''}</p>
        <small>${sub}</small>
      </div>
    </div>`;

  const levelBadge = (level) => {
    if (!level) return '<span class="level-badge level-badge--none">not triaged</span>';
    return `<span class="level-badge level-badge--${level.toLowerCase()}">${icon('activity')} ${esc(level)}</span>`;
  };

  const patientList = (people, limit = 4) => `
    <div class="incoming-people">
      ${people.slice(0, limit).map((p) => `
        <div class="incoming-person">
          <span class="mini-avatar">${esc(U.initials(p.name))}</span>
          <div class="incoming-person__copy">
            <b>${esc(p.name || 'Unnamed')}</b>
            <small>${esc(p.notes || 'No known allergies')}</small>
          </div>
          <span class="incoming-person__blood">${esc(p.bloodGroup)}</span>
          ${p.triage ? levelBadge(p.triage) : ''}
        </div>`).join('')}
      ${people.length > limit ? `<p class="incoming-more">+ ${people.length - limit} more arriving</p>` : ''}
    </div>`;

  /* Picture-only bystander answers, exactly as the witness marked them. */
  const bystanderAnswers = () => {
    const b = GL.store.state.scenario.bystander;
    if (!b) return '';
    const signs = b.signs || {};
    const any = Object.values(signs).some(Boolean);
    return `
      <div class="incoming-meta incoming-meta--bystander">
        <span>${icon('users')} ${b.victims} ${b.victims === 1 ? 'victim' : 'victims'} · bystander</span>
        ${signs.unconscious ? `<span>${icon('lying')} Unconscious</span>` : ''}
        ${signs.bleeding ? `<span>${icon('droplet')} Heavy bleeding</span>` : ''}
        ${signs.breathing ? `<span>${icon('lungs')} Breathing trouble</span>` : ''}
        ${signs.trapped ? `<span>${icon('trapped')} Trapped</span>` : ''}
        ${!any ? `<span>${icon(b.noSigns ? 'check-circle' : 'info')} ${b.noSigns ? 'No danger signs seen' : 'Signs not reported'}</span>` : ''}
      </div>`;
  };

  /* Multi-victim split suggestion. UI state only, keyed to one run. */
  let splitState = { key: null, confirmedAt: null };

  const splitCard = (people) => {
    const sc = GL.store.state.scenario;
    if (sc.incidentLocalRef !== splitState.key) splitState = { key: sc.incidentLocalRef, confirmedAt: null };
    if (people.length < 2) return '';
    const { plan, unassigned } = GL.store.suggestSplit(people.length);
    if (!plan.length) return '';
    return `
      <div class="split-card">
        <div class="split-card__head">
          <span>${icon('users')} Multi-victim split</span>
          <span class="tag tag--tiny">decision support</span>
        </div>
        <p class="split-card__hint">${people.length} victims over ${plan.length} hospital${plan.length === 1 ? '' : 's'} · sample free-bed data${unassigned ? ` · ${unassigned} with no free bed - escalate to 112` : ''}.</p>
        <ul class="split-card__list">
          ${plan.map((p) => `<li>
            <b>${esc(p.name)}</b>
            <span>${p.victims} ${p.victims === 1 ? 'victim' : 'victims'} · ${p.baysFree} free ${p.baysFree === 1 ? 'bay' : 'bays'}</span>
            <small>ETA ${p.eta} min · ${p.km} km</small>
          </li>`).join('')}
        </ul>
        ${splitState.confirmedAt
          ? `<p class="split-card__done">${icon('check-circle')} Split confirmed by you at ${esc(U.fmtClock(new Date(splitState.confirmedAt)))}. It is still a suggestion - the handshake stays with the receiving hospital.</p>`
          : `<div class="split-card__foot">
              <span>${icon('info')} A person must confirm. Nothing is dispatched automatically.</span>
              <button class="btn btn--ghost btn--tiny" type="button" data-action="hospital-confirm-split">${icon('check')} Confirm split</button>
            </div>`}
      </div>`;
  };

  const incomingContent = (hospital) => {
    const sc = GL.store.state.scenario;
    const awaitingHere = sc.phase === 'awaiting' && sc.activeHospital === hospital.id;
    const acceptedHere = ['accepted', 'arrived'].includes(sc.phase) && sc.activeHospital === hospital.id;
    const activeElsewhere = ['awaiting', 'accepted', 'arrived'].includes(sc.phase) && sc.activeHospital && sc.activeHospital !== hospital.id;
    const activeHospital = sc.activeHospital ? GL.store.hospitalFor(sc.activeHospital) : null;
    const spot = GL.store.spotFor(sc.spot);
    const people = GL.store.checkedPassengers();
    const level = GL.store.highestLevel();

    if (activeElsewhere) {
      return `
        <div class="incoming-empty incoming-empty--other">
          <span class="incoming-empty__icon">${icon('broadcast')}</span>
          <p class="eyebrow">Live alert elsewhere</p>
          <h3>${esc(activeHospital.name)} has the handshake.</h3>
          <p>${esc(GL.store.phaseLabel())} · ${esc(spot.name)} · ${people.length} ${people.length === 1 ? 'person' : 'people'}. You can view that receiving desk.</p>
          <button class="btn btn--ghost" type="button" data-action="hospital-select" data-id="${activeHospital.id}">Switch to ${esc(activeHospital.shortName)} ${icon('arrow-right')}</button>
        </div>`;
    }

    if (awaitingHere) {
      return `
        <div class="incoming-active">
          <div class="incoming-active__head">
            <div class="incoming-active__title">
              <span class="pulse-dot pulse-dot--red"></span>
              <div><p class="eyebrow eyebrow--red">Incoming alert · needs a human</p><h3>${esc(spot.short)} · ${people.length} ${people.length === 1 ? 'person' : 'people'}</h3></div>
            </div>
            <div class="countring countring--red countring--small" data-countdown data-deadline="${sc.deadline || 0}" data-total="${sc.deadlineTotal}">
              <div class="countring__inner"><b data-countdown-num>20</b><small>s</small></div>
            </div>
          </div>
          <div class="incoming-meta">
            <span>${icon('pin')} ${esc(spot.name)}</span>
            <span>${icon('ambulance')} ETA ${D.etaMinutes(spot, hospital)} min · ${D.kmBetween(spot, hospital)} km</span>
            <span>${icon('broadcast')} ${esc(sc.triggerLabel || 'Crash sensor')}</span>
            ${sc.incidentRef ? `<span>${icon('wifi')} Supabase ${esc(sc.incidentRef)} · drill</span>` : ''}
            ${level ? levelBadge(level) : '<span class="level-badge level-badge--none">crew to triage</span>'}
          </div>
          ${bystanderAnswers()}
          ${patientList(people)}
          ${splitCard(people)}
          <div class="prep-row">
            <span>${icon('bed')} Trauma bay on hold</span>
            <span>${icon('droplet')} O− blood: ${hospital.bloodBank['O−']} units</span>
            <span>${icon('users')} ${esc(hospital.team)}</span>
          </div>
          <div class="incoming-actions">
            <button class="btn btn--success" type="button" data-action="hospital-accept">${icon('check')} Accept &amp; prepare</button>
            <button class="btn btn--ghost" type="button" data-action="hospital-pass">Decline / pass on</button>
          </div>
          <p class="incoming-note">${icon('clock')} If no one accepts in 20 seconds, the alert moves to the next trauma-capable hospital automatically.</p>
        </div>`;
    }

    if (acceptedHere) {
      const arrived = sc.phase === 'arrived';
      return `
        <div class="incoming-active incoming-active--accepted">
          <div class="incoming-active__head">
            <div class="incoming-active__title">
              <span class="pulse-dot pulse-dot--green"></span>
              <div><p class="eyebrow eyebrow--green">${arrived ? 'On scene' : 'Accepted · preparing'}</p><h3>${esc(spot.short)} · ${people.length} ${people.length === 1 ? 'person' : 'people'}</h3></div>
            </div>
            <span class="tag tag--green">${icon(arrived ? 'check' : 'ambulance')} ${arrived ? 'arrived' : 'en route'}</span>
          </div>
          <div class="incoming-meta">
            <span>${icon('pin')} ${esc(spot.name)}</span>
            <span>${icon('clock')} Accepted in ${esc(U.fmtSecs(sc.alertToAccept))}</span>
            <span>${icon('users')} ${esc(hospital.team)}</span>
            ${level ? levelBadge(level) : '<span class="level-badge level-badge--none">crew to triage</span>'}
          </div>
          ${bystanderAnswers()}
          ${!arrived ? `
          <div class="ambulance-strip ambulance-strip--hospital">
            <div class="ambulance-strip__head"><span>${icon('ambulance')} Ambulance en route</span><b data-ambulance-pct>0%</b></div>
            <div class="ambulance-track"><i data-ambulance-progress></i></div>
            <div class="ambulance-strip__foot"><span>${esc(hospital.name)} ← ${esc(spot.short)}</span><span>demo animation</span></div>
          </div>` : ''}
          ${patientList(people)}
          ${splitCard(people)}
          <div class="prep-row">
            <span>${icon('bed')} Bay ${String(Math.max(1, hospital.baysFree)).padStart(2, '0')} ready</span>
            <span>${icon('droplet')} O− reserved</span>
            <span>${icon('clipboard')} Medical card opened</span>
          </div>
          <div class="incoming-actions">
            ${!arrived ? `<button class="btn btn--primary" type="button" data-action="hospital-arrive">${icon('ambulance')} Mark ambulance arrived</button>` : `<button class="btn btn--success" type="button" data-action="hospital-ack-arrival">${icon('check')} Handover acknowledged</button>`}
            <a class="btn btn--ghost" href="#demo" data-view="demo">Open field view</a>
          </div>
          <p class="incoming-note">${icon('shield')} The trauma team sees the medical card before the doors open. Blood group and allergies travel with the alert.</p>
        </div>`;
    }

    return `
      <div class="incoming-empty">
        <div class="radar" aria-hidden="true"><span></span><span></span><span></span><i></i></div>
        <div>
          <p class="eyebrow">All quiet</p>
          <h3>No incoming alerts.</h3>
          <p>The receiving desk is ready. Run a crash in the sandbox to see an alert arrive here, with the medical card attached.</p>
          <a href="#demo" class="btn btn--primary" data-view="demo">${icon('play')} Run a crash simulation</a>
        </div>
      </div>`;
  };

  const noticesHTML = (hospital) => {
    const notices = GL.store.state.notices.filter((n) => n.hospitalId === hospital.id);
    return `
      <section class="card ops-card notices-card">
        <div class="section-head section-head--compact">
          <div><p class="eyebrow">Pre-arrival notices</p><h2>Triage ahead of the doors.</h2></div>
          <span class="tag">${notices.filter((n) => n.status === 'new').length} new</span>
        </div>
        ${notices.length ? `
          <div class="notice-list">
            ${notices.map((n) => `
              <div class="notice ${n.status === 'new' ? 'is-new' : 'is-ack'}">
                <div class="notice__level level-badge level-badge--${n.level.toLowerCase()}">${icon('activity')} ${esc(n.level)}</div>
                <div class="notice__copy">
                  <b>${esc(n.name)}</b>
                  <small>${esc(n.summary)} · ETA ${n.eta} min</small>
                </div>
                <span class="notice__status">${n.status === 'new' ? 'awaiting ack' : 'acknowledged'}</span>
                ${n.status === 'new'
                  ? `<button class="btn btn--tiny btn--ghost" type="button" data-action="hospital-ack" data-id="${n.id}">${icon('check')} Acknowledge</button>`
                  : `<button class="btn btn--tiny btn--ghost" type="button" data-action="hospital-dismiss" data-id="${n.id}" aria-label="Dismiss notice">${icon('x')}</button>`}
              </div>`).join('')}
          </div>` : `
          <div class="notice-empty">
            ${icon('clipboard')}
            <p><b>No pre-arrival notices.</b> Send one from the triage console to brief the trauma team before a patient arrives.</p>
            <a href="#triage" data-view="triage" class="text-link">Open triage console ${icon('arrow-right')}</a>
          </div>`}
      </section>`;
  };

  const readinessHTML = (hospital) => {
    const ops = GL.store.state.hospitalOps[hospital.id] || { baysFree: 0 };
    const blood = hospital.bloodBank;
    const bloodOrder = ['O−', 'O+', 'A+', 'B+', 'AB+'];
    const maxUnits = 24;
    return `
      <section class="card ops-card readiness-card">
        <div class="section-head section-head--compact">
          <div><p class="eyebrow">Trauma readiness</p><h2>What is free, right now?</h2></div>
          <span class="status-inline"><span class="dot dot--green"></span> on shift</span>
        </div>
        <div class="readiness-bay">
          <span class="readiness-bay__icon">${icon('bed')}</span>
          <div class="readiness-bay__copy"><b>Trauma bays</b><small>${ops.baysFree} free of ${hospital.bays} · ${esc(hospital.capacity)}</small></div>
          <div class="stepper" role="group" aria-label="Adjust free trauma bays">
            <button type="button" data-action="hospital-beds" data-delta="-1" aria-label="One fewer free bay" ${ops.baysFree <= 0 ? 'disabled' : ''}>${icon('minus')}</button>
            <b>${ops.baysFree}</b>
            <button type="button" data-action="hospital-beds" data-delta="1" aria-label="One more free bay" ${ops.baysFree >= hospital.bays ? 'disabled' : ''}>${icon('plus')}</button>
          </div>
        </div>
        <div class="readiness-team">
          <div class="readiness-team__row">
            <span class="readiness-team__icon">${icon('users')}</span>
            <div><b>${esc(hospital.team)}</b><small>${hospital.teams} ${hospital.teams === 1 ? 'team' : 'teams'} on call · theatre ready</small></div>
            <span class="tag tag--green">ready</span>
          </div>
        </div>
        <div class="blood-bank">
          <div class="blood-bank__head">
            <span><b>Blood bank</b><small>units available</small></span>
            <span class="tag ${blood['O−'] <= 5 ? 'tag--red' : 'tag--green'}">O− ${blood['O−']}</span>
          </div>
          ${bloodOrder.map((group) => {
            const units = blood[group] || 0;
            return `
            <div class="blood-row ${units === 0 ? 'is-empty' : ''} ${group === 'O−' && units <= 5 ? 'is-low' : ''}">
              <span class="blood-key">${esc(group)}</span>
              <div class="blood-track"><i style="width:${Math.min(100, (units / maxUnits) * 100)}%"></i></div>
              <b>${units}</b>
            </div>`;
          }).join('')}
          <p class="blood-note">${icon('info')} Unknown victim uses emergency O− until the hospital types a sample.</p>
        </div>
      </section>`;
  };

  const activityHTML = (hospital) => {
    const sc = GL.store.state.scenario;
    const feed = [];
    if (sc.activeHospital === hospital.id && ['awaiting', 'accepted', 'arrived'].includes(sc.phase)) {
      feed.push({
        icon: sc.phase === 'awaiting' ? 'broadcast' : 'check',
        text: sc.phase === 'awaiting' ? `Live alert from ${D.spotById(sc.spot).short} awaiting acceptance` : `Alert accepted · ${sc.phase === 'arrived' ? 'ambulance on scene' : 'ambulance en route'}`,
        at: Date.now(),
        tone: sc.phase === 'awaiting' ? 'live' : 'green'
      });
    }
    GL.store.state.notices.filter((n) => n.hospitalId === hospital.id).slice(0, 2).forEach((n) => {
      feed.push({ icon: 'clipboard', text: `${n.level} pre-arrival notice · ${n.name}`, at: n.at, tone: n.level === 'RED' ? 'red' : 'amber' });
    });
    GL.store.state.drills.filter((d) => d.hospital === hospital.id).slice(0, 3).forEach((d) => {
      feed.push({ icon: 'check-circle', text: `${d.sample ? 'Sample' : 'Demo'} handshake accepted in ${U.fmtSecs(d.alertToAccept)}`, at: d.at, tone: 'muted' });
    });
    if (!feed.length) {
      feed.push(
        { icon: 'clipboard', text: 'Night shift handover completed', time: '07:55', tone: 'muted' },
        { icon: 'droplet', text: 'Blood bank stock counted', time: '08:10', tone: 'muted' },
        { icon: 'bed', text: 'Trauma bay 2 cleaned and ready', time: '09:05', tone: 'green' }
      );
    }
    return `
      <section class="card ops-card activity-card">
        <div class="section-head section-head--compact">
          <div><p class="eyebrow">Shift feed</p><h2>This desk, lately.</h2></div>
          <span class="dot dot--live" title="Sample activity"></span>
        </div>
        <ul class="activity">
          ${feed.slice(0, 6).map((item) => `
            <li class="activity__item activity__item--${item.tone}">
              <span class="activity__icon">${icon(item.icon)}</span>
              <p>${esc(item.text)}</p>
              <span class="activity__time mono">${item.time || U.relative(item.at)}</span>
            </li>`).join('')}
        </ul>
        <p class="activity-note">${icon('info')} Sample shift data. No real patients.</p>
      </section>`;
  };

  let lastLiveHospital = null;

  /* Bay radar + sample ward bed map. */
  const bayMapHTML = (hospital) => {
    const ops = GL.store.state.hospitalOps[hospital.id] || { baysFree: hospital.baysFree };
    const free = ops.baysFree;
    const sc = GL.store.state.scenario;
    const incomingHere = ['awaiting', 'accepted', 'arrived'].includes(sc.phase) && sc.activeHospital === hospital.id;
    const bays = Array.from({ length: hospital.bays }, (_, i) => {
      const n = i + 1;
      const status = incomingHere && n === 1 ? 'incoming' : n <= free ? 'free' : 'occupied';
      const label = status === 'free' ? 'free' : status === 'incoming' ? 'incoming alert' : 'sample occupant';
      return `<div class="bay-tile bay-tile--${status}"><b>${String(n).padStart(2, '0')}</b><span>${label}</span></div>`;
    }).join('');
    let seed = hospital.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 7);
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const wards = [['Trauma', 12], ['ICU', 10], ['Ward', 16], ['OT', 6]];
    const rows = wards.map(([name, beds]) => {
      const cells = Array.from({ length: beds }, () => rand() < 0.68 ? '<i class="bed is-full"></i>' : '<i class="bed"></i>').join('');
      return `<div class="bed-row"><span>${name}</span><div class="bed-cells">${cells}</div></div>`;
    }).join('');
    return `
      <section class="card bay-card">
        <div class="section-head section-head--compact">
          <div><p class="eyebrow">Bay radar · sample</p><h2>Where an ambulance can land.</h2></div>
          <span class="tag tag--tiny">sample occupancy</span>
        </div>
        <div class="bay-tiles">${bays}</div>
        <div class="bed-map" aria-label="Sample bed occupancy by ward">${rows}</div>
        <p class="bay-note">${icon('info')} Bay states follow the free-bay control above; ward occupancy is sample data.</p>
      </section>`;
  };

  const render = () => {
    const state = GL.store.state;
    const hospitals = D.hospitals.filter((h) => h.trauma);
    const sc = state.scenario;
    // Open the receiving desk of the hospital that got the alert. Snapped
    // once per alert so a judge lands on the right screen, then the tabs
    // stay free to browse.
    const liveHospitalId = ['awaiting', 'accepted', 'arrived'].includes(sc.phase) && sc.activeHospital
      ? sc.activeHospital : null;
    if (!liveHospitalId) {
      lastLiveHospital = null;
    } else if (liveHospitalId !== lastLiveHospital) {
      lastLiveHospital = liveHospitalId;
      state.hospitalId = liveHospitalId;
    }
    const hospital = GL.store.hospitalFor(state.hospitalId);
    const ops = state.hospitalOps[hospital.id] || { baysFree: 0 };
    const notices = state.notices.filter((n) => n.hospitalId === hospital.id && n.status === 'new');
    const incoming = notices.length + (['awaiting', 'accepted', 'arrived'].includes(sc.phase) && sc.activeHospital === hospital.id ? 1 : 0);
    const hospitalDrills = state.drills.filter((d) => d.hospital === hospital.id);
    const medianAccept = GL.store.median(hospitalDrills.map((d) => d.alertToAccept));
    const acceptedText = medianAccept == null ? (hospital.avgAccept ? hospital.avgAccept + 's' : '—') : U.fmtSecs(medianAccept);

    return `
    <div class="view view--hospital">
      <div class="page-heading">
        <div>
          <p class="eyebrow"><span class="dot dot--live"></span> Command · receiving</p>
          <h1>The receiving end of the link.</h1>
          <p>Accept a handshake, see the medical card before the doors open, and keep the trauma bay honest.</p>
        </div>
        <span class="mono demo-date">SANDBOX · ${esc(hospital.phone)}</span>
      </div>

      <div class="hospital-tabs" role="tablist" aria-label="Choose hospital">
        ${hospitals.map((h) => {
          const selected = h.id === hospital.id;
          const bays = (state.hospitalOps[h.id] || {}).baysFree ?? h.baysFree;
          const hasAlert = ['awaiting', 'accepted', 'arrived'].includes(sc.phase) && sc.activeHospital === h.id;
          return `
          <button class="hospital-tab ${selected ? 'is-active' : ''}" type="button" role="tab" aria-selected="${selected}" data-action="hospital-select" data-id="${h.id}">
            <span class="hospital-tab__dot" style="--hosp:${h.colour}"></span>
            <span class="hospital-tab__copy"><b>${esc(h.shortName)}</b><small>${esc(h.levelShort)} · ${bays} bays free</small></span>
            ${hasAlert ? '<span class="hospital-tab__live"><span class="dot dot--live"></span>live</span>' : ''}
          </button>`;
        }).join('')}
      </div>

      <div class="kpi-grid">
        ${kpiCard({ iconName: 'bed', label: 'Trauma bays free', value: `${ops.baysFree}<small class="kpi__slash"> / ${hospital.bays}</small>`, sub: 'Open now · adjust below', tone: 'gold' })}
        ${kpiCard({ iconName: 'droplet', label: 'Emergency O− units', value: hospital.bloodBank['O−'], unit: 'units', sub: hospital.bloodBank['O−'] <= 5 ? 'Low · notify blood bank' : 'Above the demo threshold', tone: hospital.bloodBank['O−'] <= 5 ? 'red' : '' })}
        ${kpiCard({ iconName: 'broadcast', label: 'Incoming right now', value: incoming, unit: incoming === 1 ? 'alert' : 'alerts', sub: incoming ? 'A human decision is needed' : 'All quiet at this desk', tone: incoming ? 'amber' : '' })}
        ${kpiCard({ iconName: 'clock', label: 'Median acceptance', value: acceptedText, sub: medianAccept == null ? 'Sample baseline' : `${hospitalDrills.length} logged handshakes` })}
      </div>

      <div class="hospital-grid">
        <div class="hospital-main">
          <section class="card incoming-card">
            <div class="section-head section-head--compact">
              <div><p class="eyebrow">Incoming</p><h2>${esc(hospital.name)}</h2></div>
              <span class="tag">${esc(hospital.levelShort)} · ${esc(hospital.area)}</span>
            </div>
            ${incomingContent(hospital)}
          </section>
          ${bayMapHTML(hospital)}
          ${noticesHTML(hospital)}
          ${activityHTML(hospital)}
        </div>
        <aside class="hospital-side">
          ${readinessHTML(hospital)}
          <section class="card ops-card protocol-card">
            <div class="section-head section-head--compact">
              <div><p class="eyebrow">Protocol</p><h2>The 20-second rule.</h2></div>
              ${icon('shield')}
            </div>
            <ol class="protocol">
              <li><span>01</span><p><b>Read the alert.</b> Location, patient count, triage and medical card.</p></li>
              <li><span>02</span><p><b>Accept or pass.</b> Silence is treated as a pass after 20 seconds.</p></li>
              <li><span>03</span><p><b>Prepare the bay.</b> Team, O− if needed, and the card on screen.</p></li>
            </ol>
            <p class="protocol__note">${icon('info')} No real acceptance happens here. This is a design demo.</p>
          </section>
        </aside>
      </div>
    </div>`;
  };

  Object.assign(GL.actions, {
    'hospital-select': (data) => {
      if (GL.store.setHospital(data.id)) GL.render();
    },
    'hospital-accept': () => {
      if (GL.store.accept()) GL.render();
    },
    'hospital-pass': () => {
      if (GL.store.pass('declined by receiving desk')) GL.render();
    },
    'hospital-arrive': () => {
      if (GL.store.arrive()) GL.render();
    },
    'hospital-ack-arrival': () => {
      GL.toast('Handover acknowledged. This demo run is complete.', { type: 'success' });
    },
    'hospital-ack': (data) => {
      if (GL.store.ackNotice(data.id)) GL.render();
    },
    'hospital-dismiss': (data) => {
      GL.store.dismissNotice(data.id);
      GL.render();
    },
    'hospital-beds': (data) => {
      const hospital = GL.store.hospitalFor(GL.store.state.hospitalId);
      GL.store.adjustBays(hospital.id, Number(data.delta));
      GL.render();
    },
    'hospital-confirm-split': () => {
      splitState.confirmedAt = Date.now();
      GL.toast('Split confirmed. It stays a suggestion - the receiving hospital runs the handshake.', { type: 'success' });
      GL.render();
    }
  });

  GL.views = GL.views || {};
  GL.views.hospital = { render };
})(window.GL = window.GL || {});
