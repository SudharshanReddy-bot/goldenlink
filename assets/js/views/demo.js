/* Setu — live crash simulation */
(function (GL) {
  'use strict';
  const U = GL.util;
  const D = GL.data;
  const { esc, icon } = U;

  const wizardState = {
    step: 1,
    ageGroup: 'Adult',
    victims: 1,
    signs: { unconscious: false, bleeding: false, breathing: false, trapped: false },
    noSigns: false,
    spot: 'north',
    note: ''
  };

  const phaseCopy = () => {
    const sc = GL.store.state.scenario;
    const spot = D.spotById(sc.spot);
    const hospital = sc.activeHospital ? GL.store.hospitalFor(sc.activeHospital) : null;
    switch (sc.phase) {
      case 'arming':
        return { label: 'Crash detected', text: 'Cancel window running. Nothing has been sent yet.', tone: 'red' };
      case 'awaiting':
        return { label: 'Awaiting hospital', text: `${hospital ? hospital.name : 'Nearest hospital'} has the alert and the medical card.`, tone: 'amber' };
      case 'accepted':
        return { label: 'Accepted', text: `${hospital ? hospital.name : 'The hospital'} is preparing. Ambulance en route.`, tone: 'green' };
      case 'arrived':
        return { label: 'On scene', text: 'Ambulance has arrived. The demo handoff is complete.', tone: 'green' };
      case 'cancelled':
        return { label: 'Stood down', text: 'The cancel window worked. Nothing left the phone.', tone: 'muted' };
      case 'failed':
        return { label: 'Escalated to 112', text: 'No trauma hospital accepted. The fallback was used.', tone: 'red' };
      case 'dispatching':
        return { label: 'Sending alert', text: 'Finding the nearest trauma-ready hospital.', tone: 'amber' };
      default:
        return { label: 'Ready for a run', text: `People loaded, location set to ${spot.name}. Trigger a crash when you are ready.`, tone: 'gold' };
    }
  };

  const mapsHref = (loc) => `https://www.google.com/maps?q=${loc.lat},${loc.lng}`;
  const gpsChip = (sc) => sc.location
    ? `<a class="tag tag--tiny tag--green tag--link" href="${mapsHref(sc.location)}" target="_blank" rel="noopener" title="Open the GPS position in Maps">${icon('pin')} GPS ${sc.location.lat.toFixed(4)}, ${sc.location.lng.toFixed(4)}</a>`
    : '';

  const rosterHTML = () => {
    const sc = GL.store.state.scenario;
    return sc.passengers.map((p, i) => `
      <div class="roster-row ${p.travelling === false ? 'is-off' : ''}">
        <label class="pax-check" title="${p.travelling === false ? 'Not travelling' : 'Travelling today'}">
          <input type="checkbox" data-bind="scenario.passengers.${i}.travelling" data-rerender="true" ${p.travelling === false ? '' : 'checked'} aria-label="${esc(p.name || 'Person ' + (i + 1))} travelling">
          <span class="pax-check__box">${icon('check')}</span>
        </label>
        <div class="roster-fields">
          <div class="roster-name-row">
            <input class="roster-name" data-bind="scenario.passengers.${i}.name" value="${esc(p.name)}" placeholder="Name, age, seat" aria-label="Name and age for person ${i + 1}">
            ${p.triage ? `<span class="level-badge level-badge--${p.triage.toLowerCase()}">${icon('activity')} ${p.triage}</span>` : ''}
          </div>
          <div class="roster-meta">
            <label class="blood-pick" title="Blood group">
              <span class="blood-pick__mark">${esc(p.bloodGroup === 'Unknown' ? '?' : p.bloodGroup)}</span>
              <select data-bind="scenario.passengers.${i}.bloodGroup" aria-label="Blood group for ${esc(p.name || 'person ' + (i + 1))}">
                ${D.bloodGroups.map((g) => `<option value="${esc(g)}" ${g === p.bloodGroup ? 'selected' : ''}>${esc(g)}</option>`).join('')}
              </select>
            </label>
            <input class="roster-note" data-bind="scenario.passengers.${i}.notes" value="${esc(p.notes)}" placeholder="Allergies, medicines" aria-label="Allergies and medicines for ${esc(p.name || 'person ' + (i + 1))}">
          </div>
        </div>
        <button class="roster-remove" type="button" data-action="demo-remove-pax" data-index="${i}" aria-label="Remove ${esc(p.name || 'person')}" title="Remove person">${icon('trash')}</button>
      </div>`).join('');
  };

  const mapHTML = () => {
    const sc = GL.store.state.scenario;
    const spot = D.spotById(sc.spot);
    const active = sc.activeHospital ? GL.store.hospitalFor(sc.activeHospital) : null;
    const live = ['arming', 'awaiting', 'accepted', 'arrived'].includes(sc.phase);
    const route = active && ['awaiting', 'accepted', 'arrived'].includes(sc.phase)
      ? D.routeFor(spot, active) : null;
    const closest = GL.store.candidateHospitals()[0];
    const hospitals = D.hospitals;

    return `
      <div class="map-frame">
        <svg class="city-map" viewBox="0 0 720 420" role="img" aria-label="${esc(spot.name)} — trauma hospital map">
          <defs>
            <pattern id="mapGrid" width="30" height="30" patternUnits="userSpaceOnUse">
              <path d="M30 0H0V30" fill="none" stroke="#bcd4e8" stroke-opacity=".045"/>
            </pattern>
            <radialGradient id="mapGlow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(360 210) rotate(90) scale(340)">
              <stop stop-color="#17324a" stop-opacity=".55"/><stop offset="1" stop-color="#0a1420" stop-opacity="0"/>
            </radialGradient>
            <filter id="mapPinGlow" x="-200%" y="-200%" width="500%" height="500%">
              <feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
          </defs>
          <rect width="720" height="420" fill="#0a1420"/>
          <rect width="720" height="420" fill="url(#mapGrid)"/>
          <rect width="720" height="420" fill="url(#mapGlow)"/>

          <g fill="#ffffff" opacity=".025">
            <rect x="30" y="40" width="92" height="62" rx="5"/><rect x="158" y="32" width="56" height="40" rx="4"/>
            <rect x="430" y="38" width="70" height="52" rx="4"/><rect x="636" y="58" width="54" height="72" rx="4"/>
            <rect x="56" y="252" width="70" height="64" rx="4"/><rect x="250" y="300" width="88" height="52" rx="4"/>
            <rect x="506" y="286" width="66" height="58" rx="4"/><rect x="616" y="344" width="76" height="44" rx="4"/>
          </g>
          <g stroke="#89a4b9" stroke-opacity=".055" stroke-width="1">
            <path d="M30 102h92M158 72h56M430 90h70M636 130h54M56 316h70M250 352h88M506 344h66M616 388h76"/>
          </g>

          <!-- water -->
          <path d="M-30 398C90 360 170 386 260 364s180 16 260-14 160-28 230-6" fill="none" stroke="#0c2233" stroke-width="34"/>
          <path d="M-30 398C90 360 170 386 260 364s180 16 260-14 160-28 230-6" fill="none" stroke="#1d4058" stroke-width="1" opacity=".6"/>

          <!-- roads -->
          <g fill="none" stroke-linecap="round">
            <path d="M-30 214C130 198 240 230 370 220s215-14 380 26" stroke="#1b2a3a" stroke-width="24"/>
            <path d="M-30 214C130 198 240 230 370 220s215-14 380 26" stroke="#8fa6b9" stroke-opacity=".16" stroke-width="1" stroke-dasharray="13 15"/>
            <path d="M305-30C318 88 370 150 392 240s-8 150-6 210" stroke="#1b2a3a" stroke-width="18"/>
            <path d="M305-30C318 88 370 150 392 240s-8 150-6 210" stroke="#8fa6b9" stroke-opacity=".14" stroke-width="1" stroke-dasharray="10 14"/>
            <path d="M616-30C612 84 620 170 618 260s2 120 6 190" stroke="#1b2a3a" stroke-width="20"/>
            <path d="M616-30C612 84 620 170 618 260s2 120 6 190" stroke="#8fa6b9" stroke-opacity=".14" stroke-width="1" stroke-dasharray="10 14"/>
            <path d="M140-30C150 90 142 220 150 330s8 90 6 120" stroke="#1b2a3a" stroke-width="16"/>
            <path d="M-30 338C120 318 240 344 380 326s230-18 370 4" stroke="#192838" stroke-width="14"/>
            <path d="M-30 92C110 78 220 100 340 84s250-16 410 18" stroke="#182635" stroke-width="9"/>
            <path d="M-30 92C110 78 220 100 340 84s250-16 410 18" stroke="#8fa6b9" stroke-opacity=".1" stroke-width="1" stroke-dasharray="8 12"/>
          </g>
          <g font-family="JetBrains Mono, monospace" font-size="8.5" letter-spacing="1.3" fill="#738a9d" opacity=".65">
            <text x="60" y="200">NH-48 WEST</text>
            <text x="330" y="388">RING ROAD</text>
            <text x="632" y="74">CITY CENTRE</text>
            <text x="168" y="52">PERAMBUR</text>
          </g>

          ${hospitals.map((h) => {
            const isActive = active && active.id === h.id;
            const dist = D.kmBetween(spot, h);
            const labelY = h.id === 'district' ? -34 : 34;
            const isClosest = closest && closest.hospital.id === h.id && h.trauma;
            return `
            <g class="map-hosp ${isActive ? 'is-active' : ''} ${h.trauma ? 'is-trauma' : 'is-clinic'} ${isClosest ? 'is-closest' : ''}" transform="translate(${h.x} ${h.y})">
              ${isClosest ? '<circle class="map-halo" r="31" fill="none" stroke="#f2c14e" stroke-opacity=".4" stroke-width="1.2" stroke-dasharray="3 5"/>' : ''}
              ${isActive ? `<circle r="34" fill="${h.colour}" opacity=".1"/><circle r="26" fill="none" stroke="${h.colour}" stroke-opacity=".55" stroke-width="1.4"/>` : ''}
              <circle r="15" fill="#0d1a26" stroke="${h.trauma ? h.colour : '#4e6274'}" stroke-width="1.5"/>
              ${h.trauma
                ? `<path d="M0 -6.5v13M-6.5 0h13" stroke="${h.colour}" stroke-width="2.6" stroke-linecap="round"/>`
                : `<circle r="4.5" fill="none" stroke="#6b8194" stroke-width="1.6"/>`}
              <text class="map-hosp__name" text-anchor="middle" y="${labelY}">${esc(h.shortName)}</text>
              <text class="map-hosp__meta" text-anchor="middle" y="${labelY + (labelY > 0 ? 13 : -13)}">${h.trauma ? `${h.levelShort} · ${dist} km` : 'No trauma unit'}</text>
              ${isActive ? `<g transform="translate(22 -20)"><circle r="7.5" fill="${h.colour}"/><path d="M-3 0l2 2 4-4.5" fill="none" stroke="#0c1620" stroke-width="1.6" stroke-linecap="round"/></g>` : ''}
            </g>`;
          }).join('')}

          ${route ? `<path class="map-route" d="${route.d}" fill="none" stroke="#f2c14e" stroke-width="2.2" stroke-dasharray="7 8" stroke-linecap="round" opacity=".9"/>` : ''}

          ${D.spots.map((sp) => {
            const current = sp.id === sc.spot;
            return `
            <g class="map-spot ${current ? 'is-current' : ''}" transform="translate(${sp.x} ${sp.y})">
              ${current && live ? `
                <circle class="map-sonar" r="20" fill="none" stroke="#ff5566" stroke-width="1.2"/>
                <circle class="map-sonar map-sonar--2" r="20" fill="none" stroke="#ff5566" stroke-width="1"/>` : ''}
              <circle r="${current ? 12 : 6}" fill="${current ? '#ff5566' : '#263c50'}" fill-opacity="${current ? '1' : '.9'}" stroke="${current ? '#0a1420' : '#6d8498'}" stroke-width="${current ? 3 : 1}"/>
              ${current ? '<circle r="3" fill="#fff" opacity=".9"/>' : ''}
              <text class="map-spot__label" text-anchor="middle" y="${sp.id === 'east' ? -19 : 24}">${esc(sp.short)}</text>
            </g>`;
          }).join('')}

          <g id="map-ambulance" class="map-ambulance" style="opacity:0">
            <circle r="20" fill="#f2c14e" opacity=".12"/>
            <circle r="15" fill="#f7f4ed" stroke="#f2c14e" stroke-width="1.6"/>
            <path d="M0 -6v12M-6 0h12" stroke="#ff5566" stroke-width="3.4" stroke-linecap="round"/>
            <circle cx="11" cy="-11" r="3" fill="#ff5566" stroke="#0a1420" stroke-width="1.4"/>
          </g>

          <g transform="translate(692 30)" opacity=".55">
            <circle r="14" fill="none" stroke="#8fa6b9" stroke-width="1"/>
            <path d="M0 -8l3 6-3 10-3-10z" fill="#8fa6b9"/>
          </g>
        </svg>
        <div class="map__topline">
          <span class="map-chip">${icon('pin')} ${esc(spot.name)}</span>
          <span class="map-chip map-chip--mono">${esc(spot.context)}</span>
        </div>
        <div class="map-legend">
          <span><i class="legend-dot legend-dot--red"></i> crash</span>
          <span><i class="legend-dot legend-dot--gold"></i> trauma-ready</span>
          <span><i class="legend-dot legend-dot--grey"></i> clinic</span>
        </div>
      </div>
      <div class="hosp-list">
        ${D.hospitals
          .map((h) => ({ h, km: D.kmBetween(spot, h), eta: D.etaMinutes(spot, h) }))
          .sort((a, b) => D.distance(spot, a.h) - D.distance(spot, b.h))
          .map(({ h, km, eta }) => {
            const isActive = active && active.id === h.id;
            const passed = sc.declined.includes(h.id);
            return `
            <div class="hosp-card ${isActive ? 'is-active' : ''} ${!h.trauma ? 'is-clinic' : ''} ${passed ? 'is-passed' : ''}">
              <div class="hosp-card__head">
                <span class="hosp-card__dot" style="--hosp:${h.colour}">${icon(h.trauma ? 'hospital' : 'pin')}</span>
                <span class="hosp-card__state">${isActive ? 'alerted' : !h.trauma ? 'no trauma' : passed ? 'passed' : 'ready'}</span>
              </div>
              <b>${esc(h.shortName)}</b>
              <small>${esc(h.levelShort)} · ${km} km</small>
              <div class="hosp-card__foot"><span>${h.trauma ? `ETA ${eta}m` : 'Not routed'}</span><span class="mono">O− ${h.bloodBank['O−']}</span></div>
            </div>`;
          }).join('')}
      </div>`;
  };

  const miniCardHTML = (limit = 3) => {
    const sc = GL.store.state.scenario;
    const people = GL.store.checkedPassengers();
    return `
      <div class="mini-card">
        <div class="mini-card__head">
          <span>${icon('id')} Medical card sent</span>
          <span class="tag tag--tiny">${people.length} ${people.length === 1 ? 'person' : 'people'}</span>
        </div>
        <ul>
          ${people.slice(0, limit).map((p) => `
            <li>
              <span class="mini-avatar">${esc(U.initials(p.name))}</span>
              <span class="mini-card__name">${esc(p.name || 'Unnamed')}<small>${esc(p.notes || 'No allergies listed')}</small></span>
              <b class="blood-tag">${esc(p.bloodGroup)}</b>
            </li>`).join('')}
          ${people.length > limit ? `<li class="mini-card__more">+ ${people.length - limit} more on the card</li>` : ''}
        </ul>
      </div>`;
  };

  const responseIdle = () => `
    <div class="response__idle">
      <div class="handshake">
        <span class="handshake__line"></span>
        <div class="handshake__node"><span>${icon('broadcast')}</span><b>Crash</b></div>
        <div class="handshake__node"><span>${icon('id')}</span><b>Card</b></div>
        <div class="handshake__node"><span>${icon('hospital')}</span><b>Hospital</b></div>
        <div class="handshake__node"><span>${icon('ambulance')}</span><b>Care</b></div>
      </div>
      <h3>Ready when you are.</h3>
      <p>Trigger a crash sensor or file a bystander report. You will see the alert, the hospital decision and every second between them.</p>
      <div class="response-rules">
        <div><b>20s</b><span>to cancel</span></div>
        <div><b>20s</b><span>for hospital</span></div>
        <div><b>auto</b><span>pass-on</span></div>
      </div>
      <div class="response__hint">${icon('info')} In a real deployment, a human at the hospital always accepts.</div>
    </div>`;

  const responseArming = () => {
    const sc = GL.store.state.scenario;
    return `
      <div class="response__arming">
        <div class="countring countring--red" data-countdown data-deadline="${sc.deadline || 0}" data-total="${sc.deadlineTotal}">
          <div class="countring__inner"><b data-countdown-num>20</b><small>seconds</small></div>
          <span class="countring__bar"><i data-countdown-bar></i></span>
        </div>
        <p class="eyebrow eyebrow--red">Cancel window</p>
        <h3>Alert is primed.</h3>
        <p>Your location and the medical card are packed. If you are okay, stop it now. Otherwise it sends itself.</p>
        ${sc.location ? `<p class="response__micro response__gps">${icon('pin')} GPS fixed · <b>${sc.location.lat.toFixed(5)}, ${sc.location.lng.toFixed(5)}</b>${sc.location.accuracy ? ` ±${Math.round(sc.location.accuracy)} m` : ''} · <a href="${mapsHref(sc.location)}" target="_blank" rel="noopener">open map</a></p>` : ''}
        <div class="response__actions">
          <button class="btn btn--ghost" type="button" data-action="demo-cancel">${icon('x')} I'm okay</button>
          <button class="btn btn--danger" type="button" data-action="demo-send-now">Send now ${icon('arrow-right')}</button>
        </div>
        <p class="response__micro">${icon('shield')} No alert is sent until the window closes.</p>
      </div>`;
  };

  const responseAwaiting = () => {
    const sc = GL.store.state.scenario;
    const hospital = GL.store.hospitalFor(sc.activeHospital);
    const spot = D.spotById(sc.spot);
    const eta = D.etaMinutes(spot, hospital);
    const km = D.kmBetween(spot, hospital);
    return `
      <div class="response__awaiting">
        <div class="decision-head">
          <span class="decision-head__icon" style="--hosp:${hospital.colour}">${icon('hospital')}</span>
          <div class="decision-head__copy">
            <p class="eyebrow eyebrow--amber">Awaiting a human</p>
            <h3>${esc(hospital.name)}</h3>
            <p>${esc(hospital.level)} · ${km} km · ETA ${eta} min</p>
          </div>
          <div class="countring countring--amber countring--small" data-countdown data-deadline="${sc.deadline || 0}" data-total="${sc.deadlineTotal}">
            <div class="countring__inner"><b data-countdown-num>20</b><small>s</small></div>
          </div>
        </div>
        <div class="handshake-tags">
          <span>${icon('pin')} ${sc.location ? `GPS ${sc.location.lat.toFixed(4)}, ${sc.location.lng.toFixed(4)}` : 'Location sent'}</span>
          <span>${icon('id')} ${GL.store.passengerCount()} cards</span>
          <span>${icon('clock')} Auto-pass</span>
          ${sc.incidentRef ? `<span>${icon('wifi')} Supabase ${esc(sc.incidentRef)} · drill</span>` : ''}
        </div>
        <div class="decision-actions">
          <button class="btn btn--success" type="button" data-action="demo-accept">${icon('check')} Accept alert</button>
          <button class="btn btn--ghost" type="button" data-action="demo-pass">Pass on</button>
        </div>
        <p class="response__micro">${icon('info')} This button is the hospital's side of the handshake. If no one answers in 20s, the alert moves on by itself.</p>
        ${miniCardHTML()}
      </div>`;
  };

  const responseAccepted = () => {
    const sc = GL.store.state.scenario;
    const hospital = GL.store.hospitalFor(sc.activeHospital);
    const spot = D.spotById(sc.spot);
    const eta = D.etaMinutes(spot, hospital);
    const arrived = sc.phase === 'arrived';
    return `
      <div class="response__accepted">
        <div class="success-orb ${arrived ? 'is-arrived' : ''}">${icon(arrived ? 'ambulance' : 'check')}</div>
        <p class="eyebrow eyebrow--green">${arrived ? 'Handover begins' : 'Handshake complete'}</p>
        <h3>${arrived ? 'Ambulance on scene.' : esc(hospital.name) + ' accepted.'}</h3>
        <p>${arrived ? 'The trauma team meets the patient at the door. This demo run is complete.' : `${esc(hospital.team)} has the medical card. Trauma bay ${Math.max(1, hospital.baysFree)} is being prepared.`}</p>
        <div class="success-metrics">
          <div><span>Alert → accepted</span><b>${esc(U.fmtSecs(sc.alertToAccept))}</b></div>
          <div><span>${arrived ? 'Total demo run' : 'Ambulance ETA'}</span><b>${arrived ? esc(U.fmtDuration((sc.arrivedAt - sc.startAt) / 1000)) : eta + ' min'}</b></div>
        </div>
        ${arrived ? '' : `
          <div class="ambulance-strip">
            <div class="ambulance-strip__head"><span>${icon('ambulance')} Ambulance en route</span><b data-ambulance-pct>0%</b></div>
            <div class="ambulance-track"><i data-ambulance-progress></i></div>
            <div class="ambulance-strip__foot"><span>${esc(hospital.shortName)} → ${esc(spot.short)}</span><span>demo animation</span></div>
          </div>`}
        <div class="response__actions response__actions--stack">
          <a class="btn btn--ghost" href="#hospital" data-view="hospital">${icon('hospital')} Open hospital ops</a>
          <button class="btn btn--primary" type="button" data-action="demo-reset">${icon('refresh')} New run</button>
        </div>
      </div>`;
  };

  const responseFailed = () => {
    const sc = GL.store.state.scenario;
    return `
      <div class="response__failed">
        <div class="fail-orb">${icon('phone')}</div>
        <p class="eyebrow eyebrow--red">Safety net</p>
        <h3>No hospital said yes.</h3>
        <p>Every trauma-ready hospital passed or timed out. In this demo, the next step is the same as real life: call 112.</p>
        <div class="fail-meta">
          <div><b>${sc.declined.length}</b><span>hospitals passed</span></div>
          <div><b>${sc.crashToAlert == null ? '—' : Math.round(sc.crashToAlert) + 's'}</b><span>crash to alert</span></div>
        </div>
        <a class="btn btn--danger btn--block" href="tel:112">${icon('phone')} Call 112 now</a>
        <button class="btn btn--ghost btn--block" type="button" data-action="demo-reset">${icon('refresh')} Reset the demo</button>
      </div>`;
  };

  const responseCancelled = () => `
    <div class="response__cancelled">
      <div class="cancel-orb">${icon('check')}</div>
      <p class="eyebrow">Clean stop</p>
      <h3>Stood down.</h3>
      <p>The alert was cancelled inside the window. No hospital was contacted, and no medical data left the phone.</p>
      <div class="cancel-meta">${icon('shield')} This is what prevents false alarms from becoming hospital noise.</div>
      <button class="btn btn--primary btn--block" type="button" data-action="demo-start-sensor">${icon('broadcast')} Try another run</button>
      <button class="btn btn--ghost btn--block" type="button" data-action="demo-set-spot" data-spot="east">${icon('pin')} Change location</button>
    </div>`;

  const response = () => {
    const sc = GL.store.state.scenario;
    const body = (() => {
      switch (sc.phase) {
        case 'arming': return responseArming();
        case 'awaiting': return responseAwaiting();
        case 'accepted':
        case 'arrived': return responseAccepted();
        case 'failed': return responseFailed();
        case 'cancelled': return responseCancelled();
        default: return responseIdle();
      }
    })();
    return `
      <aside class="card response-card" aria-label="Hospital handshake">
        <div class="response-card__head">
          <div><p class="eyebrow">The handshake</p><h2>From crash to care</h2></div>
          <span class="phase-pill phase-pill--${sc.phase}">${esc(GL.store.phaseLabel())}</span>
        </div>
        ${body}
      </aside>`;
  };

  /* ---- Printable record -------------------------------------------- */
  const stamp = (ts) => {
    if (!ts) return 'not recorded';
    try {
      return new Intl.DateTimeFormat('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      }).format(new Date(ts));
    } catch (e) { return new Date(ts).toISOString(); }
  };

  const recordHTML = () => {
    const sc = GL.store.state.scenario;
    const spot = GL.store.spotFor(sc.spot);
    const hospital = sc.activeHospital ? GL.store.hospitalFor(sc.activeHospital) : null;
    const people = GL.store.checkedPassengers();
    const gps = sc.location && Number.isFinite(Number(sc.location.lat))
      ? ` · GPS ${Number(sc.location.lat).toFixed(5)}, ${Number(sc.location.lng).toFixed(5)}`
      : '';
    const rows = [
      ['Crash time', stamp(sc.startAt)],
      ['Location', `${spot.name} - ${spot.detail}${gps}`],
      ['Alert received', stamp(sc.alertAt)],
      ['Hospital accepted', sc.acceptAt ? `${stamp(sc.acceptAt)}${hospital ? ' · ' + hospital.name : ''}` : 'not accepted'],
      ['Number injured', String(people.length)]
    ];
    return `
      <div class="print-record__page">
        <div class="print-record__head">
          <div>
            <p class="print-record__eyebrow">Setu · crash handoff record</p>
            <h1>Crash record</h1>
          </div>
          <span class="print-record__ref mono">${esc(sc.incidentRef || 'unsynced drill')}</span>
        </div>
        <p class="print-record__warn">Prototype record, not an official PM RAHAT or police document</p>
        <dl class="print-record__grid">
          ${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}
        </dl>
        <p class="print-record__foot">Sandbox drill · sample data only · trigger: ${esc(sc.triggerLabel || 'crash sensor')} · level: ${esc(sc.level || 'not triaged')} · printed ${stamp(Date.now())} · Setu v${esc((window.GL_CONFIG && window.GL_CONFIG.version) || 'dev')}</p>
      </div>`;
  };

  /* ---- Safety checklist (voice optional) --------------------------- */
  const safetyState = { checked: [false, false, false, false] };
  const safetyItems = [
    { icon: 'eye', text: 'Check your own safety first', detail: 'Moving traffic, fire or anything else that could hurt you too.' },
    { icon: 'phone', text: 'Call 112', detail: 'The national emergency number. Say where you are and what you see.' },
    { icon: 'alert', text: 'Warn approaching traffic', detail: 'Hazard lights, a torch or a waved cloth - from a safe position.' },
    { icon: 'person', text: 'Do not move the injured unless there is immediate danger', detail: 'Leave them where they are unless fire or traffic forces a move.' }
  ];

  const safetySpeak = (index, enable) => {
    const item = safetyItems[index];
    if (!item || !GL.voice) return;
    if (!GL.voice.supported) {
      GL.toast('This browser has no speech engine.', { type: 'info' });
      return;
    }
    if (!GL.voice.isEnabled()) {
      if (!enable) return;
      GL.voice.enable();
    }
    GL.voice.speak(`${index + 1}. ${item.text}. ${item.detail}`, index === 1);
  };

  const safetyHTML = () => `
    <div class="wizard-head">
      <span class="wizard-head__icon">${icon('shield')}</span>
      <div>
        <p class="eyebrow">Before you help</p>
        <h2 id="modal-title">Safety checklist</h2>
        <p>Four checks before anything else. Tap an item to mark it done, or the speaker to hear it.</p>
      </div>
    </div>
    <div class="wizard-body">
      <ol class="safety-list">
        ${safetyItems.map((item, i) => `
          <li class="safety-item ${safetyState.checked[i] ? 'is-done' : ''}">
            <button class="safety-item__main" type="button" data-action="safety-check" data-index="${i}" aria-pressed="${safetyState.checked[i]}">
              <span class="safety-item__box">${safetyState.checked[i] ? icon('check') : ''}</span>
              <span class="safety-item__icon">${icon(item.icon)}</span>
              <span class="safety-item__copy"><b>${esc(item.text)}</b><small>${esc(item.detail)}</small></span>
            </button>
            <button class="icon-btn safety-item__voice" type="button" data-action="safety-speak" data-index="${i}" aria-label="Read item ${i + 1} aloud" title="Read aloud">${icon('wave')}</button>
          </li>`).join('')}
      </ol>
      <div class="wizard-callout">
        <span>${icon('phone')}</span>
        <p><b>In a real emergency, call 112.</b> This checklist is a prototype aid, not medical advice.</p>
      </div>
      <p class="wizard-consent">${icon('info')} First-aid source: <a href="https://www.indianredcross.org/program/firstaid/" target="_blank" rel="noopener">Indian Red Cross Society - First Aid</a>. Only these four checks are given - no other medical advice.</p>
    </div>
    <div class="wizard-foot">
      <button class="btn btn--ghost" type="button" data-close-modal>Close</button>
      <span class="wizard-foot__hint">${icon('wave')} Voice is opt-in</span>
      <button class="btn btn--primary" type="button" data-action="safety-read-all">${icon('wave')} Read all aloud</button>
    </div>`;

  const timelineHTML = () => {
    const sc = GL.store.state.scenario;
    return `
      <section class="card timeline-card">
        <div class="timeline-card__head">
          <div><p class="eyebrow">Event log</p><h2>Every second, accounted for.</h2></div>
          <span class="mono timeline-clock">${sc.startAt && ['arming','awaiting','accepted','arrived','cancelled','failed'].includes(sc.phase) ? 'demo clock · live' : 'not started'}</span>
        </div>
        <div class="timeline-scroll" id="timeline-scroll">
          ${sc.log.length ? `
            <ol class="timeline">
              ${sc.log.map((entry) => `
                <li class="timeline__item timeline__item--${esc(entry.kind)}">
                  <span class="timeline__time mono">${entry.t < 10 ? entry.t.toFixed(1) : Math.round(entry.t)}s</span>
                  <span class="timeline__dot">${icon(entry.kind === 'accept' ? 'check' : entry.kind === 'danger' ? 'phone' : entry.kind === 'warning' ? 'alert' : entry.kind === 'send' ? 'send' : entry.kind === 'trigger' ? 'broadcast' : entry.kind === 'alert' ? 'hospital' : 'info')}</span>
                  <p>${esc(entry.text)}</p>
                </li>`).join('')}
            </ol>` : `
            <div class="timeline-empty">
              <span class="timeline-empty__icon">${icon('activity')}</span>
              <p><b>No events yet.</b> Trigger a crash and the log fills in real time.</p>
            </div>`}
        </div>
        <div class="timeline-card__foot">
          <span>${icon('info')} Times are click-to-click in this sandbox.</span>
          ${sc.phase === 'failed' ? '<span class="tag tag--red">Fallback used</span>' : ''}
          <button class="text-link text-link--button" type="button" data-action="demo-print-record" ${sc.startAt ? '' : 'disabled'}>${icon('printer')} Print record</button>
        </div>
      </section>`;
  };

  const metricsHTML = () => {
    const sc = GL.store.state.scenario;
    const hasRun = sc.startAt && ['arming','awaiting','accepted','arrived','cancelled','failed'].includes(sc.phase);
    const crashVal = sc.crashToAlert;
    const alertVal = sc.alertToAccept;
    const crashPct = crashVal == null ? 0 : Math.min(100, (crashVal / 60) * 100);
    const alertPct = alertVal == null ? 0 : Math.min(100, (alertVal / 120) * 100);
    const stats = GL.store.state.stats;
    return `
      <section class="card metrics-card">
        <div class="metrics-card__head">
          <div><p class="eyebrow">Run metrics</p><h2>Did the link hold?</h2></div>
          <span class="tag tag--tiny">targets</span>
        </div>
        <div class="metric-target">
          <div class="metric-target__head">
            <span>Crash → alert</span>
            <b class="${crashVal != null && crashVal > 60 ? 'is-over' : ''}">${crashVal == null ? (sc.phase === 'arming' ? 'waiting' : '—') : esc(U.fmtSecs(crashVal))}</b>
          </div>
          <div class="metric-track ${crashVal != null && crashVal > 60 ? 'is-over' : ''}"><i style="width:${crashPct}%"></i></div>
          <div class="metric-target__foot"><span>target &lt; 60s</span><span>${crashVal == null ? 'not measured' : crashVal <= 60 ? 'on target' : 'over target'}</span></div>
        </div>
        <div class="metric-target">
          <div class="metric-target__head">
            <span>Alert → accepted</span>
            <b class="${alertVal != null && alertVal > 120 ? 'is-over' : ''}">${alertVal == null ? (sc.phase === 'awaiting' ? 'waiting' : '—') : esc(U.fmtSecs(alertVal))}</b>
          </div>
          <div class="metric-track ${alertVal != null && alertVal > 120 ? 'is-over' : ''}"><i style="width:${alertPct}%"></i></div>
          <div class="metric-target__foot"><span>target &lt; 120s</span><span>${alertVal == null ? 'not measured' : alertVal <= 120 ? 'on target' : 'over target'}</span></div>
        </div>
        <div class="run-stats">
          <div><b>${stats.runs}</b><span>runs</span></div>
          <div><b>${stats.cancelled}</b><span>cancelled</span></div>
          <div><b>${stats.passed}</b><span>passed on</span></div>
          <div><b>${stats.failed}</b><span>112 calls</span></div>
        </div>
        <div class="metrics-card__foot">
          <span>${hasRun ? 'Saved to the drill log when accepted.' : 'No run in this session yet.'}</span>
          <a href="#impact" data-view="impact" class="text-link">Drill log ${icon('arrow-right')}</a>
        </div>
      </section>`;
  };

  const triggerBar = () => {
    const sc = GL.store.state.scenario;
    const info = phaseCopy();
    const busy = GL.store.isBusy();
    return `
      <section class="trigger-bar trigger-bar--${info.tone}">
        <div class="trigger-bar__status">
          <span class="trigger-orb">${icon(sc.phase === 'idle' ? 'broadcast' : sc.phase === 'arming' ? 'clock' : sc.phase === 'awaiting' ? 'hospital' : sc.phase === 'accepted' || sc.phase === 'arrived' ? 'check' : sc.phase === 'failed' ? 'phone' : 'shield')}</span>
          <div>
            <p class="eyebrow">Sandbox trigger</p>
            <div class="trigger-bar__title"><b>${esc(info.label)}</b><span class="tag tag--tiny">${esc(D.spotById(sc.spot).short)}</span>${gpsChip(sc)}</div>
            <p>${esc(info.text)}</p>
          </div>
        </div>
        <div class="trigger-bar__actions">
          <button class="btn btn--primary" type="button" data-action="demo-start-sensor" ${busy ? 'disabled' : ''}>
            <span class="btn-pulse"></span> Simulated crash
          </button>
          <button class="btn btn--bystander" type="button" data-action="demo-open-bystander" ${busy ? 'disabled' : ''}>
            ${icon('qr')} Bystander report
          </button>
          <button class="btn btn--ghost" type="button" data-action="demo-open-safety">
            ${icon('shield')} Safety checklist
          </button>
          <button class="btn btn--ghost btn--icon" type="button" data-action="demo-reset" title="Reset the demo run" aria-label="Reset the demo run">${icon('refresh')}</button>
        </div>
      </section>`;
  };

  /* ---- Real phone crash sensor ------------------------------------- */
  const sensorPanel = () => {
    if (!GL.sensor) return '';
    const s = GL.sensor.status();
    const live = s.listening;
    const pct = Math.min(100, (s.lastMag / 5) * 100);
    const stateLabel = live ? 'Listening' : s.supported ? 'Ready' : 'Unavailable';
    return `
      <section class="card sensor-card" data-tilt="4" aria-label="Phone crash sensor">
        <div class="sensor-card__head">
          <div>
            <p class="eyebrow">Real sensor · optional</p>
            <h2>Use this phone as the crash sensor.</h2>
          </div>
          <span class="tag tag--tiny ${live ? 'tag--green' : s.supported ? 'tag--gold' : 'tag--red'}" data-sensor-state>${stateLabel}</span>
        </div>
        <p class="sensor-card__hint">The accelerometer waits for a hard impact <b>and</b> a stop signature (or a GPS speed drop) before starting the 20-second cancel window. Detection only runs while this app is open. On iPhone tap Enable to grant motion access; on Android use the hosted HTTPS link or the APK. On a laptop, Simulate jerk and Shake test run the same detection code. ${U.drillHandling('Nothing leaves this device.')}</p>
        <div class="sensor-meter">
          <div class="sensor-meter__row"><span>Live acceleration</span><b class="mono" data-sensor-mag>${s.lastMag.toFixed(2)}g</b></div>
          <div class="sensor-meter__track" aria-hidden="true"><i data-sensor-bar style="width:${pct}%"></i></div>
          <div class="sensor-meter__foot">
            <span>peak <b class="mono" data-sensor-peak>${s.peak.toFixed(2)}g</b></span>
            <span>speed <b class="mono" data-sensor-speed>${s.speedKmh == null ? '—' : Math.round(s.speedKmh) + ' km/h'}</b></span>
            <span>threshold <b class="mono">${s.threshold.toFixed(1)}g</b></span>
          </div>
        </div>
        <div class="sensor-card__actions">
          <button class="btn ${live ? 'btn--ghost' : 'btn--primary'} btn--tiny" type="button" data-action="demo-sensor-toggle" ${!s.supported ? 'disabled' : ''}>${live ? 'Disable sensor' : 'Enable sensor'}</button>
          <button class="btn btn--ghost btn--tiny" type="button" data-action="demo-sensor-simulate">${icon('bolt')} Simulate jerk</button>
          <button class="btn btn--ghost btn--tiny" type="button" data-action="demo-sensor-shake">Shake test</button>
          ${[1.5, 2.2, 3, 4].map((v) => `<button class="chip ${Math.abs(s.threshold - v) < 0.05 ? 'is-active' : ''}" type="button" data-action="demo-sensor-threshold" data-value="${v}">${v.toFixed(1)}g</button>`).join('')}
        </div>
        <p class="sensor-card__note" data-sensor-note aria-live="polite">${esc(s.reason || U.drillHandling('Impact + stop detected on this device. No data is sent anywhere.'))}</p>
      </section>`;
  };

  const render = () => {
    const sc = GL.store.state.scenario;
    const people = GL.store.checkedPassengers().length;
    const presetActive = (key) => sc.preset === key;
    return `
    <div class="view view--demo">
      <div class="page-heading">
        <div>
          <p class="eyebrow"><span class="dot dot--live"></span> Command · sandbox</p>
          <h1>Run a crash, end to end.</h1>
          <p>Pick who is travelling, choose the road, trigger the alert. This is a simulation - no real calls, ${U.drillsShared() ? 'drill data, including location and names, goes to a shared demo database, not a hospital' : 'nothing saved to a hospital'}.</p>
        </div>
        <div class="page-heading__meta">
          <span class="mono demo-date">LIVE SANDBOX · ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }).toUpperCase()}</span>
        </div>
      </div>

      ${triggerBar()}
      ${sensorPanel()}

      <div class="demo-layout">
        <section class="card people-card" aria-label="People in this crash">
          <div class="people-card__head">
            <div><p class="eyebrow">People in this crash</p><h2>Who's travelling?</h2></div>
            <span class="count-chip"><b>${people}</b> on board</span>
          </div>
          <p class="people-card__hint">Untick anyone not in the vehicle today. Their saved medical card travels with the alert.</p>
          <div class="preset-row" role="group" aria-label="Load a story">
            ${Object.values(D.presets).map((preset) => `
              <button class="preset ${presetActive(preset.key) ? 'is-active' : ''}" type="button" data-action="demo-preset" data-preset="${preset.key}" ${GL.store.isBusy() ? 'disabled' : ''}>
                <span class="preset__icon">${icon(preset.icon)}</span>
                <span>${esc(preset.name)}</span>
              </button>`).join('')}
            <button class="preset ${presetActive('profile') ? 'is-active' : ''}" type="button" data-action="demo-use-profile" ${GL.store.isBusy() ? 'disabled' : ''}>
              <span class="preset__icon preset__icon--gold">${icon('id')}</span>
              <span>My card</span>
            </button>
          </div>
          <div class="roster">${rosterHTML()}</div>
          <button class="add-person" type="button" data-action="demo-add-pax" ${GL.store.isBusy() ? 'disabled' : ''}>${icon('plus')} Add a person</button>
          <p class="people-card__foot">${icon('lock')} Consent-based. ${GL.backend && GL.backend.mode === 'supabase'
            ? 'Drill data, including location and names, goes to a shared demo database. Your Medical ID card syncs only when signed in + consent on.'
            : 'Sample data stays in this browser.'}</p>
        </section>

        <section class="card map-card" aria-label="Map and nearby hospitals">
          <div class="map-card__head">
            <div>
              <p class="eyebrow">Location</p>
              <h2>${esc(D.spotById(sc.spot).name)}</h2>
              <p>${esc(D.spotById(sc.spot).detail)} · ${esc(D.spotById(sc.spot).context)}</p>
            </div>
            <div class="spot-switch" role="group" aria-label="Crash location">
              ${D.spots.map((spot) => `
                <button type="button" class="spot-btn ${spot.id === sc.spot ? 'is-active' : ''}" data-action="demo-set-spot" data-spot="${spot.id}" ${GL.store.isBusy() ? 'disabled' : ''} title="${esc(spot.name)}">
                  ${icon('pin')}<span>${esc(spot.short)}</span>
                </button>`).join('')}
            </div>
          </div>
          ${mapHTML()}
        </section>

        ${response()}
      </div>

      <div class="demo-lower">
        ${timelineHTML()}
        ${metricsHTML()}
      </div>

      <div class="demo-foot">
        <p>${icon('info')} A phone cannot see inside an injured body. This sandbox times the software handshake only — not clinical care, ambulance speed or real outcomes. <a href="#triage" data-view="triage">Check severity in the triage console ${icon('arrow-right')}</a></p>
        <span class="mono">DRY RUN ONLY</span>
      </div>
    </div>`;
  };

  /* ---- Bystander wizard ------------------------------------------- */
  const anySign = () => Object.values(wizardState.signs).some(Boolean);

  const signSummary = () => {
    const seen = [
      wizardState.signs.unconscious && 'unconscious',
      wizardState.signs.bleeding && 'heavy bleeding',
      wizardState.signs.breathing && 'breathing trouble',
      wizardState.signs.trapped && 'trapped'
    ].filter(Boolean);
    if (seen.length) return seen.join(' · ');
    return wizardState.noSigns ? 'No danger signs seen' : 'Not reported';
  };

  const severityPreview = () => {
    // Never reassuring by default: unreported signs are treated as critical,
    // exactly like an explicit "Not sure" answer.
    if (anySign()) return 'RED';
    return wizardState.noSigns ? 'AMBER' : 'RED';
  };

  const wizardStepNav = (step) => `
    <div class="wizard-progress" aria-label="Step ${step} of 3">
      ${['What you see', 'Where', 'Send'].map((label, i) => `
        <span class="${step === i + 1 ? 'is-active' : ''} ${step > i + 1 ? 'is-done' : ''}"><i>${step > i + 1 ? icon('check') : i + 1}</i>${label}</span>`).join('')}
    </div>`;

  const wizardHeader = () => `
    <div class="wizard-head">
      <span class="wizard-head__icon">${icon('qr')}</span>
      <div>
        <p class="eyebrow">No app · no registration</p>
        <h2 id="modal-title">Bystander report</h2>
        <p>You found someone who may be hurt. Answer what you can see. Do not delay calling <a href="tel:112">112</a>.</p>
      </div>
    </div>`;

  const victimTiles = () => `
    <div class="wizard-q">
      <p><b>How many people are hurt?</b><span>Tap a number.</span></p>
      <div class="pic-row">
        ${[1, 2, 3, 4].map((n) => `
          <button class="pic-tile pic-tile--count ${wizardState.victims === n ? 'is-on' : ''}" type="button"
            data-action="bystander-victims" data-value="${n}" aria-pressed="${wizardState.victims === n}"
            aria-label="${n === 4 ? '4 or more' : n} ${n === 1 ? 'person' : 'people'} hurt">
            ${icon('users')}<b>${n === 4 ? '4+' : n}</b>
          </button>`).join('')}
      </div>
    </div>`;

  const signTile = (key, iconName, label) => `
    <button class="pic-tile ${wizardState.signs[key] ? 'is-on' : ''}" type="button"
      data-action="bystander-sign" data-sign="${key}" aria-pressed="${wizardState.signs[key]}" aria-label="${esc(label)}">
      ${icon(iconName)}<span>${esc(label)}</span>
    </button>`;

  const signTiles = () => `
    <div class="wizard-q">
      <p><b>What do you see?</b><span>Tap every picture that is true. Leave the rest.</span></p>
      <div class="pic-grid">
        ${signTile('unconscious', 'lying', 'Unconscious')}
        ${signTile('bleeding', 'droplet', 'Heavy bleeding')}
        ${signTile('breathing', 'lungs', 'Breathing trouble')}
        ${signTile('trapped', 'trapped', 'Trapped')}
      </div>
      <button class="pic-tile pic-tile--ok ${wizardState.noSigns ? 'is-on' : ''}" type="button"
        data-action="bystander-no-signs" aria-pressed="${wizardState.noSigns}">
        ${icon('check-circle')}<span>No danger signs I can see</span>
      </button>
    </div>`;

  const wizardStep1 = () => {
    const level = severityPreview();
    return `
    ${wizardHeader()}
    ${wizardStepNav(1)}
    <div class="wizard-body">
      ${victimTiles()}
      ${signTiles()}
      <div class="wizard-q">
        <p><b>Rough age</b><span>Optional, but helps the crew.</span></p>
        <div class="seg seg--4">
          ${D.bystanderAgeGroups.map((age) => `<button class="seg-btn ${wizardState.ageGroup === age ? 'is-on' : ''}" type="button" data-action="bystander-age" data-value="${age}" aria-pressed="${wizardState.ageGroup === age}">${age}</button>`).join('')}
        </div>
      </div>
      <div class="wizard-q">
        <p><b>Medical card QR</b><span>Optional - photograph the card to pull its ID.</span></p>
        <label class="btn btn--ghost btn--tiny wizard-scan">
          ${icon('qr')} Scan card QR
          <input type="file" accept="image/*" capture="environment" data-bystander-qr hidden>
        </label>
      </div>
      <label class="field">
        <span>Anything else the crew should know? <small>optional</small></span>
        <input type="text" data-wizard-note placeholder="e.g. head injury, trapped leg" value="${esc(wizardState.note)}" maxlength="140">
      </label>
      <div class="wizard-estimate wizard-estimate--${level.toLowerCase()}">
        <span class="dot"></span> <b>${level} estimate</b>
        <span>${level === 'RED'
          ? (anySign() ? 'Danger signs marked. Alert + O− protocol will be flagged.' : 'Nothing marked yet - treated as critical until you mark “no danger signs”.')
          : 'No danger signs marked. Still treated as urgent.'}</span>
      </div>
    </div>
    <div class="wizard-foot">
      <button class="btn btn--ghost" type="button" data-close-modal>Cancel</button>
      <span class="wizard-foot__hint">${icon('lock')} No account needed</span>
      <button class="btn btn--primary" type="button" data-action="bystander-next">Where is it? ${icon('arrow-right')}</button>
    </div>`;
  };

  const wizardStep2 = () => `
    ${wizardHeader()}
    ${wizardStepNav(2)}
    <div class="wizard-body">
      <p class="wizard-lede">${icon('pin')} The QR tag carries the location. Confirm the place you are standing.</p>
      <div class="place-options">
        ${D.spots.map((spot) => `
          <button class="place-option ${wizardState.spot === spot.id ? 'is-active' : ''}" type="button" data-action="bystander-spot" data-spot="${spot.id}" aria-pressed="${wizardState.spot === spot.id}">
            <span class="place-option__icon">${icon('pin')}</span>
            <span class="place-option__copy"><b>${esc(spot.name)}</b><small>${esc(spot.detail)} · ${esc(spot.landmark)}</small></span>
            <span class="place-option__check">${wizardState.spot === spot.id ? icon('check') : ''}</span>
          </button>`).join('')}
      </div>
      <div class="wizard-estimate wizard-estimate--amber">
        <span class="dot"></span><b>Location accuracy</b><span>In the demo, the scanner sends a precise map pin. No “near the big flyover” guessing.</span>
      </div>
    </div>
    <div class="wizard-foot">
      <button class="btn btn--ghost" type="button" data-action="bystander-back">${icon('arrow-right')} Back</button>
      <span class="wizard-foot__hint">Step 2 of 3</span>
      <button class="btn btn--primary" type="button" data-action="bystander-next">Review report ${icon('arrow-right')}</button>
    </div>`;

  const wizardStep3 = () => {
    const spot = D.spotById(wizardState.spot);
    const level = severityPreview();
    return `
    ${wizardHeader()}
    ${wizardStepNav(3)}
    <div class="wizard-body">
      <div class="report-summary">
        <div class="report-summary__level report-summary__level--${level.toLowerCase()}">
          <span>${icon('activity')}</span>
          <div><b>${level}</b><small>demo triage estimate</small></div>
        </div>
        <div class="report-summary__grid">
          <div><span>People hurt</span><b>${wizardState.victims === 4 ? '4+' : wizardState.victims}</b></div>
          <div><span>Age</span><b>Unknown ${wizardState.ageGroup.toLowerCase()}</b></div>
          <div><span>What you saw</span><b>${esc(signSummary())}</b></div>
          <div><span>Location</span><b>${esc(spot.name)}</b></div>
          <div><span>Blood group</span><b class="is-unknown">Unknown → O− protocol</b></div>
          <div><span>Estimate</span><b>${level} · demo triage</b></div>
        </div>
        ${wizardState.note ? `<p class="report-summary__note">“${esc(wizardState.note)}”</p>` : ''}
      </div>
      <div class="wizard-callout">
        <span>${icon('phone')}</span>
        <p><b>Call 112 now if you have not already.</b> This report reaches the demo hospital screen only. It does not dispatch a real ambulance.</p>
      </div>
      <div class="wizard-consent">
        ${icon('shield')}
        <p>No name or ID required. The report is attached to an anonymous profile and shared only with the receiving demo hospital.</p>
      </div>
    </div>
    <div class="wizard-foot">
      <button class="btn btn--ghost" type="button" data-action="bystander-back">Back</button>
      <span class="wizard-foot__hint">Step 3 of 3</span>
      <button class="btn btn--danger" type="button" data-action="bystander-send">${icon('send')} Send alert</button>
    </div>`;
  };

  const renderWizard = () => {
    const html = wizardState.step === 3 ? wizardStep3() : wizardState.step === 2 ? wizardStep2() : wizardStep1();
    GL.modal.set(html);
  };

  const syncWizardNote = () => {
    const field = document.querySelector('[data-wizard-note]');
    if (field) wizardState.note = field.value;
  };

  /* Optional QR read from a card photo: uses the browser's Barcode Detector
     when available and degrades to a clear message otherwise. */
  const decodeCard = (file) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = async () => {
      URL.revokeObjectURL(url);
      if (!('BarcodeDetector' in window)) {
        GL.toast('QR scanning is not supported in this browser. Enter details manually.', { type: 'warning' });
        return;
      }
      try {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const codes = await detector.detect(img);
        if (!codes.length) {
          GL.toast('No QR code found. Try a clearer photo.', { type: 'warning' });
          return;
        }
        const text = String(codes[0].rawValue || '');
        const id = (text.match(/id\/([A-Za-z0-9-]+)/) || [])[1] || text.slice(0, 32);
        const profile = GL.store.state.profile;
        if (id && profile.id && id === profile.id) {
          wizardState.note = `Card ${id} · matches the saved medical card on this device`;
          GL.toast(`Card ${id} loaded from this device.`, { type: 'success' });
        } else {
          wizardState.note = `Card ${id || 'unknown'} · not on this device, continuing as unknown patient`;
          GL.toast('Unknown card. Continuing as an unknown patient.', { type: 'info' });
        }
        renderWizard();
      } catch (err) {
        GL.toast('The QR code could not be read.', { type: 'error' });
      }
    };
    img.onerror = () => { URL.revokeObjectURL(url); GL.toast('That image could not be opened.', { type: 'error' }); };
    img.src = url;
  };

  let qrBound = false;
  const bindQrInput = () => {
    if (qrBound) return;
    qrBound = true;
    document.addEventListener('change', (event) => {
      const input = event.target.closest('[data-bystander-qr]');
      if (input && input.files && input.files[0]) decodeCard(input.files[0]);
    });
  };

  const openBystander = () => {
    bindQrInput();
    const sc = GL.store.state.scenario;
    Object.assign(wizardState, {
      step: 1,
      ageGroup: 'Adult',
      victims: 1,
      signs: { unconscious: false, bleeding: false, breathing: false, trapped: false },
      noSigns: false,
      spot: sc.spot || 'north',
      note: ''
    });
    GL.modal.open(wizardStep1(), {
      label: 'Bystander report',
      className: 'modal--wide modal--wizard'
    });
  };

  const actions = {
    'demo-start-sensor': () => {
      const ok = GL.store.start('sensor');
      if (ok) GL.render();
    },
    'demo-sensor-toggle': async () => {
      if (!GL.sensor) return;
      if (GL.sensor.status().listening) {
        GL.sensor.disable();
        GL.toast('Phone sensor off. The simulated crash button still works.', { type: 'info' });
        GL.render();
        return;
      }
      const result = await GL.sensor.enable();
      if (result.ok) {
        GL.toast('Phone sensor on. Keep the phone mounted or in a pocket.', { type: 'success', title: 'Crash sensor listening' });
      } else {
        GL.toast(result.reason || 'Could not enable the motion sensor.', { type: 'warning', title: 'Sensor unavailable' });
      }
      GL.render();
    },
    'demo-sensor-simulate': () => {
      if (!GL.sensor) return;
      const started = GL.sensor.simulateCrash(3.6);
      GL.sensor.updateHUD();
      if (!started) GL.toast('Jerk fed in, but no run started (busy, or no stop signature).', { type: 'info' });
    },
    'demo-sensor-shake': () => {
      if (!GL.sensor) return;
      const started = GL.sensor.simulateShake();
      GL.sensor.updateHUD();
      GL.toast(started ? 'Unexpected: shaking started a run.' : 'Shaking ignored: no stop signature, no alert.', {
        type: started ? 'warning' : 'success',
        title: started ? 'False positive' : 'False alarm rejected'
      });
    },
    'demo-sensor-threshold': (data) => {
      if (!GL.sensor) return;
      GL.sensor.setThreshold(data.value);
      GL.render();
    },
    'demo-open-bystander': () => openBystander(),
    'demo-open-safety': () => {
      safetyState.checked = safetyItems.map(() => false);
      GL.modal.open(safetyHTML(), { label: 'Safety checklist', className: 'modal--wide modal--wizard' });
    },
    'safety-check': (data) => {
      const i = Number(data.index) || 0;
      safetyState.checked[i] = !safetyState.checked[i];
      if (safetyState.checked[i]) safetySpeak(i, false);
      GL.modal.set(safetyHTML());
    },
    'safety-speak': (data) => safetySpeak(Number(data.index) || 0, true),
    'safety-read-all': () => {
      if (!GL.voice) return;
      if (!GL.voice.supported) {
        GL.toast('This browser has no speech engine.', { type: 'info' });
        return;
      }
      if (!GL.voice.isEnabled()) GL.voice.enable();
      GL.voice.speak(safetyItems.map((item, i) => `${i + 1}. ${item.text}. ${item.detail}`).join(' '), false);
    },
    'demo-preset': (data) => {
      if (GL.store.applyPreset(data.preset)) GL.render();
    },
    'demo-use-profile': () => {
      if (GL.store.useProfilePassenger()) {
        GL.render();
        GL.toast('Your medical card is loaded into the demo.', { type: 'success' });
      }
    },
    'demo-set-spot': (data) => {
      if (GL.store.setSpot(data.spot)) GL.render();
    },
    'demo-add-pax': () => {
      const sc = GL.store.state.scenario;
      if (GL.store.isBusy()) return;
      if (sc.passengers.length >= 8) {
        GL.toast('Eight people is enough for this demo.', { type: 'info' });
        return;
      }
      sc.passengers.push({ id: U.uid('pax'), name: '', bloodGroup: 'Unknown', notes: '', travelling: true, triage: '' });
      GL.render();
      const inputs = document.querySelectorAll('.roster-name');
      if (inputs.length) inputs[inputs.length - 1].focus();
    },
    'demo-remove-pax': (data) => {
      const sc = GL.store.state.scenario;
      if (GL.store.isBusy()) {
        GL.toast('Reset the run before editing the roster.', { type: 'warning' });
        return;
      }
      if (sc.passengers.length <= 1) {
        GL.toast('Keep at least one person in the crash.', { type: 'warning' });
        return;
      }
      sc.passengers.splice(Number(data.index), 1);
      GL.render();
    },
    'demo-cancel': () => {
      if (GL.store.cancel()) GL.render();
    },
    'demo-send-now': () => {
      if (GL.store.sendNow(false)) GL.render();
    },
    'demo-accept': () => {
      if (GL.store.accept()) {
        GL.render();
      }
    },
    'demo-pass': () => {
      if (GL.store.pass('passed by hospital')) GL.render();
    },
    'demo-reset': () => {
      GL.store.reset();
      GL.render();
      GL.toast('Sandbox reset. Same roster, clean slate.', { type: 'info', duration: 2400 });
    },
    'bystander-age': (data) => {
      syncWizardNote();
      wizardState.ageGroup = data.value;
      renderWizard();
    },
    'bystander-victims': (data) => {
      syncWizardNote();
      wizardState.victims = Math.max(1, Math.min(4, Number(data.value) || 1));
      renderWizard();
    },
    'bystander-sign': (data) => {
      syncWizardNote();
      if (!(data.sign in wizardState.signs)) return;
      wizardState.signs[data.sign] = !wizardState.signs[data.sign];
      wizardState.noSigns = false;
      renderWizard();
    },
    'bystander-no-signs': () => {
      syncWizardNote();
      wizardState.noSigns = !wizardState.noSigns;
      if (wizardState.noSigns) {
        wizardState.signs = { unconscious: false, bleeding: false, breathing: false, trapped: false };
      }
      renderWizard();
    },
    'bystander-spot': (data) => {
      syncWizardNote();
      wizardState.spot = data.spot;
      renderWizard();
    },
    'bystander-next': () => {
      syncWizardNote();
      if (wizardState.step < 3) {
        wizardState.step += 1;
        renderWizard();
      }
    },
    'bystander-back': () => {
      syncWizardNote();
      if (wizardState.step > 1) {
        wizardState.step -= 1;
        renderWizard();
      }
    },
    'bystander-send': () => {
      syncWizardNote();
      const ok = GL.store.startBystander(wizardState);
      if (ok) {
        GL.modal.close();
        if (GL.store.state.view === 'demo') GL.render();
        else GL.navigate('demo', { scroll: false });
      }
    },
    'demo-print-record': () => {
      const el = document.getElementById('print-record');
      if (!el) return;
      el.innerHTML = recordHTML();
      window.print();
    }
  };

  Object.assign(GL.actions, actions);

  GL.views = GL.views || {};
  GL.views.demo = {
    render,
    mounted() {
      const scroll = document.getElementById('timeline-scroll');
      if (scroll) scroll.scrollTop = scroll.scrollHeight;
    }
  };
})(window.GL = window.GL || {});
