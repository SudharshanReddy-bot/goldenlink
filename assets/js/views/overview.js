/* Setu — overview */
(function (GL) {
  'use strict';
  const U = GL.util;
  const D = GL.data;
  const { esc, icon, fmtNumber } = U;

  const heroVisual = () => `
    <div class="hero-map" data-tilt="3.5">
      <div class="hero-map__head">
        <span class="hero-map__tag"><span class="dot dot--live"></span> Setu handshake</span>
        <span class="mono hero-map__sim">SIMULATION</span>
      </div>
      <div class="hero-map__canvas">
        <svg viewBox="0 0 620 430" role="img" aria-label="Stylised night map showing a crash alert travelling from a fallen rider to a trauma hospital">
          <defs>
            <linearGradient id="hmSky" x1="0" y1="0" x2="620" y2="430" gradientUnits="userSpaceOnUse">
              <stop stop-color="#0a1521"/><stop offset="0.55" stop-color="#0a1320"/><stop offset="1" stop-color="#081019"/>
            </linearGradient>
            <linearGradient id="hmRoute" x1="200" y1="300" x2="450" y2="150" gradientUnits="userSpaceOnUse">
              <stop stop-color="#ff5566"/><stop offset="1" stop-color="#f2c14e"/>
            </linearGradient>
            <radialGradient id="hmPin" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(204 295) rotate(90) scale(110)">
              <stop stop-color="#ff5566" stop-opacity=".28"/><stop offset="1" stop-color="#ff5566" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="hmHosp" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(490 158) rotate(90) scale(115)">
              <stop stop-color="#f2c14e" stop-opacity=".25"/><stop offset="1" stop-color="#f2c14e" stop-opacity="0"/>
            </radialGradient>
            <pattern id="hmGrid" width="28" height="28" patternUnits="userSpaceOnUse">
              <path d="M28 0H0V28" fill="none" stroke="#a9c5dd" stroke-opacity=".055"/>
            </pattern>
            <filter id="hmGlow" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="4" result="b"/>
              <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
            <filter id="hmSoft"><feGaussianBlur stdDeviation="1.2"/></filter>
          </defs>
          <rect width="620" height="430" fill="url(#hmSky)"/>
          <rect width="620" height="430" fill="url(#hmGrid)"/>
          <circle cx="90" cy="74" r="36" fill="#f2c14e" opacity=".035"/>
          <path d="M565 30l40 8M545 44l60 12" stroke="#f2c14e" stroke-opacity=".18" stroke-width="1"/>

          <!-- city blocks -->
          <g fill="#fff" opacity=".035">
            <rect x="24" y="58" width="72" height="48" rx="4"/>
            <rect x="110" y="42" width="58" height="34" rx="3"/>
            <rect x="270" y="50" width="88" height="42" rx="4"/>
            <rect x="380" y="250" width="70" height="56" rx="4"/>
            <rect x="486" y="288" width="82" height="42" rx="4"/>
            <rect x="52" y="330" width="56" height="60" rx="4"/>
            <rect x="236" y="340" width="76" height="44" rx="4"/>
          </g>
          <g stroke="#7e95a8" stroke-opacity=".08" stroke-width="1">
            <path d="M24 106h72M110 76h58M270 92h88M380 306h70M486 330h82M52 390h56M236 384h76"/>
          </g>

          <!-- river -->
          <path d="M-30 400C110 350 190 390 300 364s180-10 340-62" stroke="#0d2436" stroke-width="44" fill="none"/>
          <path d="M-30 400C110 350 190 390 300 364s180-10 340-62" stroke="#17374d" stroke-width="1.2" fill="none" opacity=".6"/>

          <!-- roads -->
          <g fill="none" stroke-linecap="round">
            <path d="M-40 300C90 292 150 220 250 228s175 94 300 46 130-30 150-24" stroke="#182838" stroke-width="34"/>
            <path d="M-40 300C90 292 150 220 250 228s175 94 300 46 130-30 150-24" stroke="#5d7287" stroke-opacity=".22" stroke-width="1" stroke-dasharray="16 18"/>
            <path d="M120-30C145 80 220 150 246 250s8 140-4 210" stroke="#182838" stroke-width="24"/>
            <path d="M120-30C145 80 220 150 246 250s8 140-4 210" stroke="#5d7287" stroke-opacity=".2" stroke-width="1" stroke-dasharray="12 16"/>
            <path d="M438-30C420 70 458 145 500 200s65 130 45 260" stroke="#182838" stroke-width="20"/>
            <path d="M438-30C420 70 458 145 500 200s65 130 45 260" stroke="#5d7287" stroke-opacity=".18" stroke-width="1" stroke-dasharray="10 16"/>
            <path d="M0 132C150 122 260 170 390 166s150-20 250-8" stroke="#223648" stroke-width="8"/>
            <circle cx="246" cy="250" r="3" fill="#7e95a8" opacity=".35"/>
            <circle cx="500" cy="200" r="2.5" fill="#7e95a8" opacity=".3"/>
          </g>

          <ellipse cx="204" cy="295" rx="115" ry="100" fill="url(#hmPin)"/>
          <ellipse cx="490" cy="158" rx="125" ry="110" fill="url(#hmHosp)"/>

          <!-- hospital -->
          <g>
            <path d="M420 222v-26l33-18 38 18v26" fill="#0d1a26" stroke="#294053" stroke-width="1.4"/>
            <rect x="430" y="108" width="120" height="112" rx="9" fill="#0d1925" stroke="#2b4458" stroke-width="1.5"/>
            <path d="M430 132h120M448 132v88M534 132v88" stroke="#243b4e" stroke-width="1"/>
            <g fill="#f2c14e" opacity=".72">
              <rect x="441" y="144" width="13" height="9" rx="1.5"/><rect x="460" y="144" width="13" height="9" rx="1.5"/>
              <rect x="441" y="162" width="13" height="9" rx="1.5"/>
              <rect x="514" y="144" width="13" height="9" rx="1.5"/>
              <rect x="514" y="162" width="13" height="9" rx="1.5"/>
            </g>
            <g fill="#fff" opacity=".12">
              <rect x="460" y="175" width="13" height="9" rx="1.5"/><rect x="486" y="144" width="13" height="9" rx="1.5"/>
              <rect x="486" y="162" width="13" height="9" rx="1.5"/><rect x="486" y="175" width="13" height="9" rx="1.5"/>
            </g>
            <circle cx="490" cy="96" r="21" fill="#f2c14e" opacity=".12"/>
            <circle cx="490" cy="96" r="15" fill="#f2c14e"/>
            <path d="M490 88v16M482 96h16" stroke="#1a1305" stroke-width="3.2" stroke-linecap="round"/>
            <path d="M472 220v-9h28v9" fill="#0d1925" stroke="#2b4458"/>
            <path d="M472 220h90" stroke="#2b4458"/>
            <text x="490" y="352" text-anchor="middle" fill="#9fb3c4" font-family="JetBrains Mono, monospace" font-size="9" letter-spacing="1.2">CITY TRAUMA CENTRE</text>
          </g>

          <!-- alert route -->
          <path d="M204 295C292 274 352 232 452 190" fill="none" stroke="url(#hmRoute)" stroke-width="2.2" stroke-dasharray="5 7" stroke-linecap="round" opacity=".9"/>
          <circle class="hm-packet" r="3.4" fill="#f8d37c" filter="url(#hmGlow)">
            <animateMotion dur="4.2s" repeatCount="indefinite" path="M204 295C292 274 352 232 452 190"/>
          </circle>

          <!-- crash pin -->
          <g>
            <circle cx="204" cy="295" r="52" fill="none" stroke="#ff5566" stroke-opacity=".1"/>
            <circle class="hm-sonar" cx="204" cy="295" r="30" fill="none" stroke="#ff5566" stroke-opacity=".45" stroke-width="1.2">
              <animate attributeName="r" values="16;58" dur="2.8s" repeatCount="indefinite"/>
              <animate attributeName="opacity" values=".55;0" dur="2.8s" repeatCount="indefinite"/>
            </circle>
            <circle class="hm-sonar hm-sonar--2" cx="204" cy="295" r="24" fill="none" stroke="#f2c14e" stroke-opacity=".4" stroke-width="1.2">
              <animate attributeName="r" values="14;52" dur="2.8s" begin="1.2s" repeatCount="indefinite"/>
              <animate attributeName="opacity" values=".4;0" dur="2.8s" begin="1.2s" repeatCount="indefinite"/>
            </circle>
            <circle cx="204" cy="295" r="18" fill="#ff5566" opacity=".13"/>
            <circle cx="204" cy="295" r="11" fill="#ff5566" stroke="#0e1822" stroke-width="3"/>
            <circle cx="204" cy="295" r="3.4" fill="#fff" opacity=".9"/>
            <path d="M204 310l-7 18h14z" fill="#ff5566" opacity=".2"/>
          </g>

          <!-- ambulance on route -->
          <g transform="translate(348 241) rotate(-14)">
            <rect x="-22" y="-14" width="44" height="28" rx="7" fill="#f7f4ed" stroke="#0e1822" stroke-width="2"/>
            <path d="M-22 0h44" stroke="#d7d4cc"/>
            <path d="M-8 -7v14M-15 0h14" stroke="#ff5566" stroke-width="3" stroke-linecap="round"/>
            <circle cx="-13" cy="15" r="4" fill="#0e1822" stroke="#f7f4ed" stroke-width="2"/>
            <circle cx="14" cy="15" r="4" fill="#0e1822" stroke="#f7f4ed" stroke-width="2"/>
            <rect x="6" y="-11" width="8" height="3" rx="1.5" fill="#ff5566"/>
          </g>

          <!-- tiny status markers -->
          <g font-family="JetBrains Mono, monospace" font-size="8" letter-spacing="1">
            <circle cx="204" cy="244" r="2" fill="#f2c14e"/>
            <path d="M204 246v12" stroke="#f2c14e" stroke-opacity=".4" stroke-dasharray="2 3"/>
            <circle cx="490" cy="248" r="2" fill="#40d9ad"/>
          </g>
        </svg>

        <div class="hero-chip hero-chip--crash">
          <span class="hero-chip__icon hero-chip__icon--red">${icon('pin')}</span>
          <span class="hero-chip__copy"><b>Crash detected</b><small>NH-48 · 23:41 · 1 rider</small></span>
          <span class="hero-chip__pulse"></span>
        </div>
        <div class="hero-chip hero-chip--accept">
          <span class="hero-chip__icon hero-chip__icon--green">${icon('check')}</span>
          <span class="hero-chip__copy"><b>Trauma team ready</b><small>Accepted in 38s · bay 2</small></span>
        </div>
        <div class="hero-chip hero-chip--amb">
          <span class="hero-chip__icon hero-chip__icon--gold">${icon('ambulance')}</span>
          <span class="hero-chip__copy"><b>Ambulance en route</b><small>ETA 7 min · card shared</small></span>
        </div>
      </div>
      <div class="hero-map__foot">
        <span><span class="dot dot--green"></span> 3 trauma hospitals online</span>
        <span class="mono">agree → accept → arrive</span>
      </div>
    </div>`;

  const statCard = ({ value, suffix, prefix, decimals, label, sub, iconName, tag }) => `
    <article class="stat-card">
      <div class="stat-card__top">
        <span class="stat-icon">${icon(iconName)}</span>
        ${tag ? `<span class="tag tag--tiny">${esc(tag)}</span>` : ''}
      </div>
      <p class="stat-card__value">
        <span data-count="${value}" ${decimals ? `data-decimals="${decimals}"` : ''} ${suffix ? `data-suffix="${esc(suffix)}"` : ''} ${prefix ? `data-prefix="${esc(prefix)}"` : ''}>0</span>
      </p>
      <p class="stat-card__label">${label}</p>
      ${sub ? `<p class="stat-card__sub">${sub}</p>` : ''}
    </article>`;

  const render = () => {
    const s = GL.store.state;
    const hospitals = D.hospitals.filter((h) => h.trauma);
    const drill = GL.store.drillSummary();
    const latest = s.drills[0];
    const latestHospital = latest ? GL.store.hospitalFor(latest.hospital) : null;

    return `
    <div class="view view--overview">
      <section class="hero hero--home">
        <div class="hero__copy" data-depth="-5">
          <p class="eyebrow"><span class="dot dot--live"></span> Emergency care, connected</p>
          <h1>After a crash,<br><em>every second has a link.</em></h1>
          <p class="hero__lead">Setu carries the location, the medical card and the number of people hurt to the nearest trauma-ready hospital — even when the victim cannot speak.</p>
          <div class="hero__actions">
            <a href="#demo" class="btn btn--primary btn--lg" data-view="demo">${icon('play')} Run a live crash <span class="btn__arrow">${icon('arrow-right')}</span></a>
            <a href="#medical" class="btn btn--ghost btn--lg" data-view="medical">${icon('id')} Open a medical card</a>
            <button class="btn btn--ghost btn--lg" type="button" data-action="judge-open">${icon('target')} Judge mode · 90s</button>
          </div>
          <div class="hero__proof">
            <div><span>Crash → alert</span><b>&lt; 60s</b><small>design target</small></div>
            <div><span>Alert → accepted</span><b>&lt; 120s</b><small>with auto-pass</small></div>
            <div><span>Unknown victim</span><b>O−</b><small>until typed</small></div>
          </div>
        </div>
        <div class="hero__visual" data-depth="8">${heroVisual()}</div>
      </section>

      <section class="bento overview-bento" aria-label="Setu at a glance">
        ${statCard({ value: 177175, label: 'road deaths recorded in India in 2024', sub: 'Behind every number, a household waiting.', iconName: 'heart', tag: 'MoRTH 2024' })}
        ${statCard({ value: 485, label: 'families face a road death every day', sub: 'Roughly 20 people every hour.', iconName: 'clock' })}
        ${statCard({ value: 46.2, decimals: 1, suffix: '%', label: 'of the dead were two-wheeler riders', sub: 'The largest single group by far.', iconName: 'bike' })}
        ${statCard({ value: 36.6, decimals: 1, suffix: '%', label: 'of deaths happened on National Highways', sub: 'On only about 2.1% of road length.', iconName: 'route' })}

        <article class="card card--flow span-8 reveal">
          <div class="section-head">
            <div>
              <p class="eyebrow">The link, in four moves</p>
              <h2>A quiet system for a loud moment.</h2>
            </div>
            <span class="tag">From pocket to trauma bay</span>
          </div>
          <div class="flow">
            ${D.steps.map((step) => `
              <div class="flow__item">
                <div class="flow__rail"><span class="flow__num">${step.number}</span></div>
                <span class="flow__icon">${icon(step.icon)}</span>
                <h3>${esc(step.title)}</h3>
                <p>${esc(step.text)}</p>
              </div>`).join('')}
          </div>
          <div class="flow__foot">
            <p>${icon('info')} A hospital always has the final say. No alert is accepted silently.</p>
            <a href="#demo" class="text-link" data-view="demo">See it happen ${icon('arrow-right')}</a>
          </div>
        </article>

        <article class="card card--ops span-4 reveal">
          <div class="section-head section-head--compact">
            <div>
              <p class="eyebrow">Live system</p>
              <h2>Who is ready now?</h2>
            </div>
            <span class="dot dot--live"></span>
          </div>
          <div class="ops-list">
            ${hospitals.map((h) => `
              <div class="ops-row">
                <span class="ops-row__mark" style="--mark:${h.colour}">${icon('hospital')}</span>
                <div class="ops-row__text">
                  <b>${esc(h.shortName)}</b>
                  <small>${esc(h.levelShort)} · ${h.baysFree}/${h.bays} bays free</small>
                </div>
                <span class="ops-row__state">${icon('check')} ready</span>
              </div>`).join('')}
            <div class="ops-row ops-row--fallback">
              <span class="ops-row__mark ops-row__mark--red">${icon('phone')}</span>
              <div class="ops-row__text"><b>112 fallback</b><small>Always the safety net</small></div>
              <span class="tag tag--red">always</span>
            </div>
          </div>
          <div class="ops-foot">
            <div>
              <span class="mono">LAST DRILL</span>
              ${latest && latestHospital ? `<b>${fmtNumber(latest.crashToAlert || 0, latest.crashToAlert < 10 ? 1 : 0)}s → accepted</b>` : '<b>No drill yet</b>'}
              <small>${latest && latestHospital ? esc(latestHospital.shortName) + ' · ' + U.relative(latest.at) : 'Run one in the sandbox'}</small>
            </div>
            <a href="#hospital" data-view="hospital" class="icon-btn icon-btn--solid" aria-label="Open hospital operations">${icon('arrow-up-right')}</a>
          </div>
        </article>

        <article class="card card--unknown span-5 reveal">
          <div class="unknown-art" aria-hidden="true">
            <div class="unknown-art__qr">
              ${'<span></span>'.repeat(25)}
            </div>
            <span class="unknown-art__scan"></span>
            <span class="unknown-art__badge">${icon('qr')} GL TAG</span>
          </div>
          <div class="unknown-copy">
            <p class="eyebrow">Built for the unknown</p>
            <h2>No phone. No ID.<br>No one who knows them.</h2>
            <p>A bystander answers four plain-language questions. Setu creates an unregistered patient, marks blood as unknown and starts the O− protocol — no app install needed.</p>
            <ul class="check-list">
              <li>${icon('check')} QR tag on a helmet, bike or wallet</li>
              <li>${icon('check')} Bystander report in under 60 seconds</li>
              <li>${icon('check')} Hospital gets severity before arrival</li>
            </ul>
            <a href="#demo" data-view="demo" class="text-link">Try a bystander report ${icon('arrow-right')}</a>
          </div>
        </article>

        <article class="card card--compare span-7 reveal">
          <div class="section-head">
            <div>
              <p class="eyebrow">What's different</p>
              <h2>Adds to 112. Does not replace it.</h2>
            </div>
            <span class="tag">PM RAHAT aware</span>
          </div>
          <div class="compare">
            <div class="compare__head"><span></span><span>Manual call</span><span class="compare__gold">${icon('sparkle')} Setu</span></div>
            ${D.novelty.map((row) => `
              <div class="compare__row">
                <span>${esc(row.label)}</span>
                <span>${esc(row.manual)}</span>
                <span class="compare__win">${icon('check')} ${esc(row.golden)}</span>
              </div>`).join('')}
          </div>
          <div class="compare__note">
            <span class="mono">DESIGN PRINCIPLE</span>
            <p>An alert moves on automatically when no one answers. A named human at the hospital still accepts, so the system never pretends to be a doctor.</p>
          </div>
        </article>

        <article class="card card--evidence span-7 reveal">
          <div class="section-head">
            <div>
              <p class="eyebrow">The evidence</p>
              <h2>Who is dying on our roads?</h2>
            </div>
            <span class="mono card__meta">INDIA · 2024</span>
          </div>
          <div class="evidence-bars">
            ${D.roadUsers.map((row) => `
              <div class="evidence-bar" style="--bar:${row.value}%">
                <div class="evidence-bar__label"><span>${icon(row.icon)} ${esc(row.label)}</span><b>${row.value}%</b></div>
                <div class="evidence-bar__track"><i></i></div>
              </div>`).join('')}
          </div>
          <div class="evidence-foot">
            <p>${icon('info')} 1,77,175 deaths in 2024. Nearly half were on two-wheelers.</p>
            <a href="#impact" class="text-link" data-view="impact">Explore the numbers ${icon('arrow-right')}</a>
          </div>
        </article>

        <article class="card card--pilot span-5 reveal">
          <p class="eyebrow">The pilot</p>
          <h2>One road. One hospital.<br>One crew.</h2>
          <p class="card--pilot__lede">We start small on purpose. One stretch of highway, one trauma team, volunteers who agree to join. We learn what breaks before asking anyone to scale.</p>
          <div class="pilot-route">
            ${D.roadmap.map((phase, i) => `
              <div class="pilot-stop ${i === 0 ? 'is-now' : ''}">
                <span class="pilot-stop__node">${String(i + 1).padStart(2, '0')}</span>
                <div><b>${esc(phase.phase)}</b><small>${esc(phase.title)}</small></div>
              </div>`).join('')}
          </div>
          <div class="pilot-foot">
            <span>${icon('shield')} Consent-first · opt-in cards</span>
            <a href="#impact" class="text-link" data-view="impact">Cost the pilot ${icon('arrow-right')}</a>
          </div>
        </article>

        <article class="cta-band span-12 reveal">
          <div class="cta-band__glow"></div>
          <div>
            <p class="eyebrow eyebrow--gold">The demo is the argument</p>
            <h2>Watch a crash become a hospital handshake.</h2>
            <p>Everyone has 20 seconds to cancel. A bystander can speak for someone unknown. Every step is timed, including the failures.</p>
          </div>
          <div class="cta-band__actions">
            <a href="#demo" data-view="demo" class="btn btn--primary">${icon('play')} Run the sandbox</a>
            <a href="#triage" data-view="triage" class="btn btn--ghost">${icon('activity')} Try the triage console</a>
          </div>
        </article>

        <div class="fine-print span-12">
          <span>${icon('info')} Demo only. Hospitals, people and response times are illustrative.</span>
          <span>Evidence: ${esc(D.evidence.source)}</span>
        </div>
      </section>
    </div>`;
  };

  GL.views = GL.views || {};
  GL.views.overview = {
    render,
    mounted() {
      // The counters and reveals are handled by the shared observer in util.js.
    }
  };
})(window.GL = window.GL || {});
