/* Setu — app shell and live DOM updates */
(function (GL) {
  'use strict';

  const U = GL.util;
  const { icon, esc } = U;

  const NAV = [
    { group: 'Command', items: [
      { id: 'overview', label: 'Overview', icon: 'grid', note: 'The mission at a glance' },
      { id: 'demo', label: 'Live demo', icon: 'broadcast', note: 'Run a crash, end to end', badge: 'Sandbox' },
      { id: 'cinematic3d', label: 'Cinematic 3D', icon: 'target', note: 'Tactical diorama replay', badge: '3D' },
      { id: 'hospital', label: 'Hospital ops', icon: 'hospital', note: 'Handshake + pre-arrival' }
    ] },
    { group: 'Prepare', items: [
      { id: 'medical', label: 'Medical ID', icon: 'id', note: 'Everything a crew must know' },
      { id: 'triage', label: 'Triage console', icon: 'activity', note: 'Severity in two stages' },
      { id: 'lab', label: 'Sensor lab', icon: 'wave', note: 'Record, peak, export CSV' }
    ] },
    { group: 'Evidence', items: [
      { id: 'impact', label: 'Impact & evidence', icon: 'chart', note: 'Numbers, drills, pilot' }
    ] }
  ];

  const pageMeta = {
    overview: { title: 'Overview', crumb: 'Mission control' },
    demo: { title: 'Live demo', crumb: 'Command · simulation' },
    cinematic3d: { title: 'Cinematic 3D', crumb: 'Command · diorama' },
    hospital: { title: 'Hospital operations', crumb: 'Command · receiving' },
    medical: { title: 'Medical ID', crumb: 'Prepare · your card' },
    triage: { title: 'Triage console', crumb: 'Prepare · severity' },
    lab: { title: 'Sensor lab', crumb: 'Prepare · sensing' },
    impact: { title: 'Impact & evidence', crumb: 'Evidence · outcomes' }
  };

  /* Setu mark: two shores joined by a bridge of light. */
  const brandMark = `
    <span class="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 40 40" fill="none">
        <rect x="1" y="1" width="38" height="38" rx="12" fill="url(#brandGrad)"/>
        <path d="M9 27 C 14 16.5, 26 16.5, 31 27" stroke="#151005" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M13 27 H27" stroke="#151005" stroke-width="2" stroke-linecap="round"/>
        <circle cx="9" cy="27" r="2.6" fill="#151005"/>
        <circle cx="31" cy="27" r="2.6" fill="#151005"/>
        <circle cx="20" cy="21.6" r="1.7" fill="#151005"/>
        <defs>
          <linearGradient id="brandGrad" x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
            <stop stop-color="#ffdf90"/><stop offset="1" stop-color="#e8a91c"/>
          </linearGradient>
        </defs>
      </svg>
    </span>`;

  const navStatus = () => {
    const sc = GL.store.state.scenario;
    if (sc.phase === 'awaiting' || sc.phase === 'accepted') {
      return `<span class="nav-live"><span class="dot dot--live"></span>live</span>`;
    }
    return '';
  };

  const navHTML = (active) => NAV.map((group) => `
    <div class="nav-group">
      <p class="nav-group__label">${esc(group.group)}</p>
      ${group.items.map((item) => `
        <a class="nav-link ${active === item.id ? 'is-active' : ''}"
           href="#${item.id}" data-view="${item.id}" aria-current="${active === item.id ? 'page' : 'false'}">
          <span class="nav-link__icon">${icon(item.icon)}</span>
          <span class="nav-link__text">
            <b>${esc(item.label)}</b>
            <small>${esc(item.note)}</small>
          </span>
          ${item.id === 'hospital' ? navStatus() : ''}
          ${item.badge ? `<span class="nav-badge">${esc(item.badge)}</span>` : ''}
        </a>`).join('')}
    </div>`).join('');

  const themeIcon = () => document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon';

  const backendLabel = (source) => {
    if (!source || source.mode === 'local') return 'Local demo data';
    if (!source.configured) return 'Supabase config needed';
    const queued = source.queued ? ` · ${source.queued} queued` : '';
    if (source.state === 'checking') return 'Checking Supabase…';
    if (source.state === 'connected') {
      return `Supabase · ${source.hospitals} ${source.hospitals === 1 ? 'hospital' : 'hospitals'}${queued}`;
    }
    if (source.state === 'stale') return `Supabase · reconnecting${queued}`;
    return `Local fallback · backend offline${queued}`;
  };

  const backendTone = (source) => {
    if (!source || source.mode === 'local') return 'local';
    if (source.state === 'connected') return 'live';
    if (source.state === 'checking') return 'wait';
    return 'warn';
  };

  const backendPillHTML = () => {
    const source = GL.backend ? GL.backend.status() : null;
    const label = backendLabel(source);
    return `
      <button class="backend-pill" type="button" data-action="backend-info" data-backend-pill data-tone="${backendTone(source)}"
        aria-label="Data source: ${esc(label)}. Open connection details." title="${esc(label)}">
        <span class="backend-pill__dot" aria-hidden="true"></span>
        <span data-backend-label>${esc(label)}</span>
        <span class="backend-pill__more" aria-hidden="true">${icon('info')}</span>
      </button>`;
  };

  const refreshBackendStatus = () => {
    const source = GL.backend ? GL.backend.status() : null;
    const label = backendLabel(source);
    const tone = backendTone(source);
    document.querySelectorAll('[data-backend-pill]').forEach((node) => {
      node.dataset.tone = tone;
      const copy = node.querySelector('[data-backend-label]');
      if (copy) copy.textContent = label;
      node.setAttribute('aria-label', 'Data source: ' + label + '. Open connection details.');
      node.setAttribute('title', label);
    });
  };

  const shell = (view) => {
    const s = GL.store.state;
    const meta = pageMeta[view] || pageMeta.overview;
    const initials = U.initials(s.profile.name);
    return `
    <a class="skip-link" href="#view" data-action="skip-to-main">Skip to main content</a>
    <div class="app-shell">
      ${/* Focusable targets for the hash router, so every in-app link has a
           real destination (axe skip-link rule) without entering tab order. */ ''}
      <div class="route-anchors">${Object.keys(pageMeta).map((id) => `<span id="${id}" tabindex="-1"></span>`).join('')}</div>
      <aside class="sidebar" id="sidebar" aria-label="Main navigation">
        <a href="#overview" class="brand" data-view="overview" aria-label="Setu home">
          ${brandMark}
          <span class="brand__text">
            <b>Setu</b>
            <small>Emergency response</small>
          </span>
        </a>
        <nav class="nav">${navHTML(view)}</nav>
        <div class="sidebar__foot">
          <div class="sandbox-card">
            <div class="sandbox-card__top">
              <span class="dot dot--live"></span>
              <b>Sandbox online</b>
              <span class="tag tag--tiny">Demo</span>
            </div>
            <p>Sample hospitals and people. No real calls are made.</p>
            <a href="#demo" data-view="demo" class="sandbox-card__link">Open the simulation ${icon('arrow-right')}</a>
          </div>
          ${backendPillHTML()}
          <div class="sidebar__legal">
            <span>Setu · concept</span>
            <span>IIT Madras · 2026</span>
          </div>
        </div>
      </aside>
      <div class="sidebar-scrim" data-action="close-sidebar" aria-hidden="true"></div>
      <div class="app-main">
        <header class="topbar">
          <button class="icon-btn topbar__menu" type="button" data-action="toggle-sidebar" aria-label="Open navigation">
            ${icon('menu')}
          </button>
          <div class="topbar__left">
            <span class="topbar__mobile-brand">${icon('broadcast')}<span class="topbar__mobile-word">Setu</span></span>
            <div class="breadcrumb">
              <span>Workspace</span>
              ${icon('chevron-down', 'breadcrumb__chev')}
              <b>${esc(meta.title)}</b>
            </div>
          </div>
          <div class="topbar__right">
            <span class="topbar__clock">${icon('clock')}<span data-clock>--:--</span><small>IST</small></span>
            <button class="emergency-chip" type="button" data-action="open-emergency" aria-label="Real emergency 112 — call now">
              <span class="emergency-chip__pulse"></span>
              <span>Real emergency</span>
              <b>112</b>
            </button>
            <button class="icon-btn" type="button" data-action="install-app" aria-label="Install this app" title="Install this app" ${GL.installPrompt ? '' : 'hidden'}>${icon('download')}</button>
            <button class="icon-btn" type="button" data-action="voice-toggle" aria-pressed="false" aria-label="Toggle voice guidance" title="Voice guidance">${icon('wave')}</button>
            <button class="icon-btn" type="button" data-theme-toggle data-action="toggle-theme" aria-label="Toggle theme">${icon(themeIcon())}</button>
            <a href="#medical" data-view="medical" class="topbar__profile">
              <span class="avatar" data-profile-initials>${esc(initials)}</span>
              <span class="topbar__profile-text">
                <b data-profile-name>${esc(U.firstName(s.profile.name))}</b>
                <small>Medical ID</small>
              </span>
              <span class="sr-only">— open your medical card</span>
            </a>
          </div>
        </header>
        <main class="page" id="view" tabindex="-1"></main>
        <div class="net-banner" data-net-banner role="status" ${navigator.onLine ? 'hidden' : ''}>Offline - the app still works; queued writes sync when you reconnect.</div>
        <footer class="app-footer">
          <p><b>Setu</b> is a concept demo. It does not connect to real emergency services. In an emergency, call <b>112</b>.</p>
          <p>Built around the 112 &amp; PM RAHAT ecosystem · Sample data only · <span class="mono">v${esc((window.GL_CONFIG && window.GL_CONFIG.version) || 'dev')}</span></p>
        </footer>
      </div>
    </div>`;
  };

  const updateClock = () => {
    const time = U.fmtClock();
    document.querySelectorAll('[data-clock]').forEach((node) => { node.textContent = time; });
  };

  const updateAvatar = () => {
    document.querySelectorAll('[data-profile-initials]').forEach((node) => {
      node.textContent = U.initials(GL.store.state.profile.name);
    });
    document.querySelectorAll('[data-profile-name]').forEach((node) => {
      node.textContent = U.firstName(GL.store.state.profile.name);
    });
  };

  const routeGeometry = () => {
    const sc = GL.store.state.scenario;
    const hospital = sc.activeHospital ? GL.store.hospitalFor(sc.activeHospital) : null;
    if (!hospital) return null;
    const spot = GL.store.spotFor(sc.spot);
    const dx = hospital.x - spot.x;
    const dy = hospital.y - spot.y;
    const dist = Math.hypot(dx, dy) || 1;
    const bend = Math.min(90, dist * 0.22);
    const cx = (spot.x + hospital.x) / 2 + (-dy / dist) * bend;
    const cy = (spot.y + hospital.y) / 2 + (dx / dist) * bend;
    return { spot, hospital, cx, cy };
  };

  const updateAmbulance = () => {
    const g = document.getElementById('map-ambulance');
    if (!g) return;
    const sc = GL.store.state.scenario;
    const geo = routeGeometry();
    if (!geo) { g.style.opacity = '0'; return; }
    if (sc.phase === 'awaiting') {
      g.style.opacity = '0';
      return;
    }
    if (sc.phase !== 'accepted' && sc.phase !== 'arrived') {
      g.style.opacity = '0';
      return;
    }
    g.style.opacity = '1';
    const p = GL.store.ambulanceProgress();
    const routeT = 1 - p;
    const pt = GL.data.strokePoint(geo.spot.x, geo.spot.y, geo.cx, geo.cy, geo.hospital.x, geo.hospital.y, routeT);
    g.style.transform = `translate(${pt.x}px, ${pt.y}px)`;
    const bar = document.querySelector('[data-ambulance-progress]');
    if (bar) bar.style.width = Math.round(p * 100) + '%';
    const pct = document.querySelector('[data-ambulance-pct]');
    if (pct) pct.textContent = Math.round(p * 100) + '%';
  };

  const updateLive = () => {
    updateClock();
    const now = Date.now();
    document.querySelectorAll('[data-countdown]').forEach((el) => {
      const deadline = Number(el.dataset.deadline);
      const total = Number(el.dataset.total || 20) * 1000;
      if (!deadline) return;
      const remaining = Math.max(0, deadline - now);
      const seconds = Math.ceil(remaining / 1000);
      const arc = total ? Math.max(0, Math.min(1, remaining / total)) * 360 : 0;
      el.style.setProperty('--arc', arc.toFixed(1) + 'deg');
      const number = el.querySelector('[data-countdown-num]');
      if (number) number.textContent = seconds;
      const bar = el.querySelector('[data-countdown-bar]');
      if (bar) bar.style.width = (total ? (remaining / total) * 100 : 0) + '%';
      el.classList.toggle('is-critical', seconds <= 5);
    });
    updateAmbulance();
  };

  let lastRenderedView = null;
  let lastModule = null;

  const renderCurrent = ({ scroll = false } = {}) => {
    const app = document.getElementById('app');
    if (!app) return;
    const state = GL.store.state;
    const view = GL.views[state.view] ? state.view : 'overview';
    if (state.view !== view) state.view = view;
    /* Route-based CSS: apply this view's stylesheets before it renders. */
    if (window.setu && window.setu.applyViewCss) window.setu.applyViewCss(view);
    app.innerHTML = shell(view);
    const host = document.getElementById('view');
    const module = GL.views[view];
    if (lastModule && lastModule !== module && typeof lastModule.destroy === 'function') {
      try { lastModule.destroy(); } catch (e) {}
    }
    lastModule = module;
    // Views may return an HTML string or a DOM node. DOM nodes let a view
    // build itself with safe APIs instead of innerHTML.
    const output = module.render();
    if (output && typeof output === 'object' && typeof output.nodeType === 'number') {
      host.replaceChildren(output);
    } else {
      host.innerHTML = output;
    }
    // Cinematic entrance only when the view actually changes, never on
    // every re-render (a 20-second countdown must not flicker).
    if (view !== lastRenderedView) {
      lastRenderedView = view;
      host.classList.add('is-entering');
      window.setTimeout(() => host.classList.remove('is-entering'), 700);
    }
    if (typeof module.mounted === 'function') module.mounted();
    GL.observe(host);
    updateLive();
    document.title = `Setu — ${pageMeta[view].title}`;
    if (scroll) window.scrollTo({ top: 0, behavior: 'auto' });
    document.body.classList.remove('sidebar-open');
  };

  let renderTimer = null;

  GL.render = ({ scroll = false } = {}) => {
    clearTimeout(renderTimer);
    renderCurrent({ scroll });
  };

  GL.requestRender = () => {
    const state = GL.store.state;
    if (!['demo', 'hospital', 'overview', 'impact'].includes(state.view)) return;
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => {
      if (GL.modal.isOpen()) return;
      // Do not pull a form field out from under someone mid-interaction.
      const active = document.activeElement;
      if (active && active.matches && active.matches('input, textarea, select')) return;
      renderCurrent();
    }, 40);
  };

  GL.navigate = (view, options = {}) => {
    const go = () => {
      if (!GL.views[view]) view = 'overview';
      GL.store.state.view = view;
      if (location.hash !== '#' + view) {
        try { history.pushState({ view }, '', '#' + view); } catch (e) { location.hash = view; }
      }
      GL.render({ scroll: options.scroll !== false });
      const host = document.getElementById('view');
      if (host && !options.scroll) host.focus({ preventScroll: true });
    };
    if (!GL.views[view] && GL.loadView) GL.loadView(view).then(go);
    else go();
  };

  const openEmergency = () => {
    GL.modal.open(`
      <div class="modal-hero modal-hero--red">
        <span class="modal-hero__icon">${icon('phone')}</span>
        <div>
          <p class="eyebrow eyebrow--red">For a real, happening emergency</p>
          <h2 id="modal-title">Call 112 now.</h2>
          <p>Setu is a design demo. It cannot send ambulances or reach a hospital. In India, <b>112</b> connects you to emergency services.</p>
        </div>
      </div>
      <div class="modal-body">
        <div class="mini-steps">
          <div class="mini-step"><span>1</span><p><b>Say the location first.</b> Road name, landmark, direction of travel.</p></div>
          <div class="mini-step"><span>2</span><p><b>Say what you see.</b> Awake? Breathing normally? Heavy bleeding?</p></div>
          <div class="mini-step"><span>3</span><p><b>Stay on the line.</b> Keep the person still unless there is immediate danger.</p></div>
        </div>
        <p class="modal-note">${icon('info')} Do not move a suspected spinal injury unless they are in danger. Do not give food or water.</p>
        <div class="modal-actions">
          <button class="btn btn--ghost" type="button" data-close-modal>Close</button>
          <a class="btn btn--danger" href="tel:112">${icon('phone')} Dial 112</a>
        </div>
      </div>`, { label: 'Emergency information', className: 'modal--medium' });
  };

  const openBackendInfo = () => {
    const source = GL.backend ? GL.backend.status() : null;
    const local = !source || source.mode === 'local';
    const hospitalCount = source ? source.hospitals || GL.data.hospitals.length : GL.data.hospitals.length;

    if (local) {
      GL.modal.open(`
        <div class="modal-hero modal-hero--gold">
          <span class="modal-hero__icon">${icon('wifi')}</span>
          <div>
            <p class="eyebrow">Data source</p>
            <h2 id="modal-title">Local demo data.</h2>
            <p>This copy uses the built-in sample hospital directory and keeps everything in this browser. It needs no network connection.</p>
          </div>
        </div>
        <div class="modal-body">
          <p class="backend-copy">To connect the managed Supabase backend (Phases 1–6), open <code>assets/js/config.js</code> and add your project URL and public anon key. The beginner steps are in <code>supabase/README.md</code>. Incidents, drills and costs then sync as drill data; the medical card needs sign-in + consent (Medical ID page).</p>
          <dl class="backend-facts">
            <dt>Storage</dt><dd>This browser only</dd>
            <dt>Hospitals</dt><dd>${hospitalCount} sample sites</dd>
            <dt>Backend</dt><dd>Not connected</dd>
          </dl>
          <p class="modal-note">${icon('lock')} Nothing leaves this browser in local mode. Connect Supabase in <code>config.js</code> to share drill data - and the medical profile syncs only when you are signed in <b>and</b> consent is on.</p>
          <div class="modal-actions">
            <button class="btn btn--ghost" type="button" data-close-modal>Close</button>
          </div>
        </div>`, { label: 'Data source', className: 'modal--medium' });
      return;
    }

    const stateText = {
      checking: 'Checking the connection…',
      connected: 'Connected',
      stale: 'Refresh failed · keeping last known data',
      offline: 'Offline · using built-in fallback'
    }[source.state] || source.state;
    const error = source.lastError
      ? `<p class="modal-note modal-note--warn">${icon('alert')} <span>${esc(source.lastError)}</span></p>`
      : '';
    const tone = source.state === 'connected' ? 'green' : source.state === 'checking' ? 'gold' : 'amber';

    GL.modal.open(`
      <div class="modal-hero modal-hero--${tone}">
        <span class="modal-hero__icon">${icon('wifi')}</span>
        <div>
          <p class="eyebrow">Data source</p>
          <h2 id="modal-title">Supabase connection.</h2>
          <p>The hospital directory can come from a managed Postgres table instead of the built-in sample list.</p>
        </div>
      </div>
      <div class="modal-body">
        <dl class="backend-facts">
          <dt>Status</dt><dd>${esc(stateText)}</dd>
          ${source.projectHost ? `<dt>Project</dt><dd>${esc(source.projectHost)}</dd>` : ''}
          <dt>Hospitals</dt><dd>${hospitalCount} loaded</dd>
          <dt>Signed in as</dt><dd>${source.userEmail ? esc(source.userEmail) : 'Not signed in'}</dd>
          <dt>Queued writes</dt><dd>${source.queued || 0} waiting to sync</dd>
          <dt>Source</dt><dd>${esc(source.source)}</dd>
          <dt>Last check</dt><dd>${source.lastCheck ? esc(U.fmtDate(source.lastCheck)) : 'Not yet'}</dd>
        </dl>
        ${error}
        <p class="modal-note">${icon('info')} Drill data, including location and names, goes to a shared demo database. Live now: hospitals (read), drill incidents (create / accept / pass / arrive), drill logs, pilot costs and - only when signed in with consent on - your medical profile. Writes that fail offline queue locally and retry. Sign in from the Medical ID page.</p>
        <div class="modal-actions">
          <button class="btn btn--ghost" type="button" data-close-modal>Close</button>
          <button class="btn btn--primary" type="button" data-action="backend-retry">${icon('refresh')} Recheck connection</button>
        </div>
      </div>`, { label: 'Data source', className: 'modal--medium' });
  };

  const toggleSidebar = () => {
    if (window.innerWidth > 1080) return;
    document.body.classList.toggle('sidebar-open');
  };

  GL.ui = {
    NAV,
    pageMeta,
    shell,
    updateLive,
    updateClock,
    updateAvatar,
    brandMark,
    openEmergency,
    openBackendInfo,
    refreshBackendStatus,
    toggleSidebar,
    icons: icon
  };

  /* ---- Judge mode: a guided 90-second path ------------------------- */
  const judgeSteps = [
    {
      short: 'Crash', title: 'A crash is detected',
      text: 'The rider goes down. Setu opens a 20-second cancel window before anything leaves the phone.',
      run: () => {
        GL.store.reset();
        const ok = GL.store.start('sensor', {
          label: 'Judge path · crash sensor',
          firstLog: 'Judge path: crash detected. 20-second cancel window started.'
        });
        GL.navigate('demo');
        return ok;
      }
    },
    {
      short: 'Alert', title: 'The alert goes out',
      text: 'No cancellation means it sends itself to the nearest trauma-ready hospital with the medical card attached.',
      run: () => {
        const sc = GL.store.state.scenario;
        if (sc.phase === 'arming') return GL.store.sendNow(false);
        return ['awaiting', 'accepted', 'arrived'].includes(sc.phase);
      }
    },
    {
      short: 'Accept', title: 'The hospital accepts',
      text: 'The receiving desk accepts and prepares a bay. In this sandbox you play both sides.',
      run: () => {
        const sc = GL.store.state.scenario;
        if (sc.activeHospital) GL.store.state.hospitalId = sc.activeHospital;
        if (sc.phase === 'awaiting') return GL.store.accept();
        return ['accepted', 'arrived'].includes(sc.phase);
      }
    },
    {
      short: 'Ambulance', title: 'The ambulance arrives',
      text: 'The handshake is complete and the trauma team has the card before the doors open.',
      run: () => {
        const sc = GL.store.state.scenario;
        if (sc.phase === 'accepted') return GL.store.arrive();
        return sc.phase === 'arrived';
      }
    },
    {
      short: 'Triage', title: 'Check severity',
      text: 'The triage console turns observations into a RED / AMBER / GREEN prompt for the receiving team.',
      run: () => { GL.navigate('triage'); return true; }
    }
  ];
  let judgeStep = 0;

  const judgeHTML = () => {
    const step = judgeSteps[judgeStep];
    return `
      <div class="modal-hero modal-hero--gold">
        <span class="modal-hero__icon">${icon('target')}</span>
        <div><p class="eyebrow">Judge mode · ${judgeStep + 1}/${judgeSteps.length}</p><h2>${esc(step.title)}</h2><p>${esc(step.text)}</p></div>
      </div>
      <div class="modal-body">
        <ol class="judge-steps">
          ${judgeSteps.map((s, i) => `<li class="${i < judgeStep ? 'is-done' : i === judgeStep ? 'is-now' : ''}"><span>${i < judgeStep ? icon('check') : i + 1}</span>${esc(s.short)}</li>`).join('')}
        </ol>
        <p class="judge-note">${icon('shield')} Simulation only. No real hospital or 112 call is made.</p>
        <div class="modal-actions">
          <button class="btn btn--ghost" type="button" data-close-modal>Exit</button>
          <button class="btn btn--primary" type="button" data-action="judge-next">${judgeStep === judgeSteps.length - 1 ? 'Finish' : 'Next'} ${icon('arrow-right')}</button>
        </div>
      </div>`;
  };

  const openJudge = () => {
    judgeStep = 0;
    GL.modal.open(judgeHTML(), { label: 'Judge mode', className: 'modal--medium' });
  };

  const nextJudge = () => {
    const step = judgeSteps[judgeStep];
    const ok = step.run();
    if (!ok) {
      GL.toast('That step could not run. Reset the sandbox and try again.', { type: 'warning' });
      return;
    }
    judgeStep += 1;
    if (judgeStep >= judgeSteps.length) {
      GL.modal.close();
      GL.navigate('impact');
      GL.toast('Judge path complete. The drill log is on this page.', { type: 'success', title: '90-second path done' });
      return;
    }
    GL.render();
    GL.modal.set(judgeHTML());
  };

  GL.actions = GL.actions || {};
  Object.assign(GL.actions, {
    'judge-open': () => openJudge(),
    'judge-next': () => nextJudge(),
    'skip-to-main': () => {
      const main = document.getElementById('view');
      if (!main) return;
      main.focus({ preventScroll: false });
    },
    'toggle-sidebar': () => toggleSidebar(),
    'close-sidebar': () => document.body.classList.remove('sidebar-open'),
    'toggle-theme': () => GL.theme.toggle(),
    'voice-toggle': (data, btn) => {
      if (!GL.voice) {
        GL.toast('Voice guidance is not available.', { type: 'info' });
        return;
      }
      const on = GL.voice.isEnabled();
      if (on) GL.voice.disable(); else GL.voice.enable();
      if (btn) btn.setAttribute('aria-pressed', on ? 'false' : 'true');
      GL.toast(on ? 'Voice guidance off.' : 'Voice guidance on.', { type: 'info', duration: 1800 });
    },
    'install-app': () => {
      if (GL.installPrompt && typeof GL.installPrompt.prompt === 'function') {
        GL.installPrompt.prompt();
        GL.installPrompt = null;
        return;
      }
      GL.toast('Use your browser menu: Install app / Add to Home screen.', { type: 'info', duration: 3600 });
    },
    'open-emergency': () => openEmergency(),
    'backend-info': () => openBackendInfo(),
    'backend-retry': (data, btn) => {
      if (!GL.backend) return;
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `${icon('refresh')} Checking…`;
      }
      GL.backend.refresh().then((result) => {
        GL.modal.close();
        if (result && result.ok) {
          if (result.changed) {
            GL.render();
            GL.toast(`Supabase connected. ${result.hospitals} hospitals loaded.`, {
              type: 'success', title: 'Backend online'
            });
          } else {
            openBackendInfo();
            GL.toast('Supabase is reachable. Hospital data is unchanged.', { type: 'success' });
          }
        } else {
          openBackendInfo();
          GL.toast('Still offline. The app is using its built-in demo data.', {
            type: 'warning', title: 'Backend unavailable'
          });
        }
      }).catch(() => {
        GL.modal.close();
        openBackendInfo();
        GL.toast('The backend check could not finish.', { type: 'error' });
      });
    },
    'close-modal': () => GL.modal.close()
  });
})(window.GL = window.GL || {});
