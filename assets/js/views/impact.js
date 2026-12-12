/* Setu — impact, evidence and pilot */
(function (GL) {
  'use strict';
  const U = GL.util;
  const D = GL.data;
  const { esc, icon, fmtNumber } = U;

  const selectedEvidence = () => {
    const key = GL.store.state.impactSelected || 'rider';
    return D.roadUsers.find((r) => r.key === key) || D.roadUsers[0];
  };

  const costResultHTML = () => {
    const range = GL.store.costRange();
    const percent = Math.min(100, (range.totalMin / 400000) * 100);
    const percentMax = Math.min(100, (range.totalMax / 400000) * 100);
    return `
      <p class="eyebrow">One-time estimate</p>
      <div class="cost-number" id="cost-total">
        <b>${fmtNumber(range.totalMin)}</b>
        <span>–</span>
        <b>${fmtNumber(range.totalMax)}</b>
        <small>INR</small>
      </div>
      <div class="cost-bar"><i style="left:${percent}%;right:${100 - percentMax}%"></i></div>
      <div class="cost-breakdown">
        <div><span>Software, setup &amp; training</span><b>₹${fmtNumber(D.costs.software)}</b></div>
        <div><span>${GL.store.state.cost.sensors ? 'Sensor units' : 'Stickers / QR tags'}</span><b>₹${fmtNumber(range.hardwareMin)} – ₹${fmtNumber(range.hardwareMax)}</b></div>
        <div><span>Vehicles covered</span><b>${fmtNumber(range.n)}</b></div>
        <div class="cost-breakdown__divider"></div>
        <div class="cost-breakdown__total"><span>Demo range</span><b>₹${fmtNumber(range.totalMin)} – ₹${fmtNumber(range.totalMax)}</b></div>
      </div>
      <p class="cost-note">${icon('info')} ${esc(D.costs.note)}</p>`;
  };

  const costCard = () => {
    const c = GL.store.state.cost;
    return `
      <section class="card cost-card">
        <div class="cost-control">
          <p class="eyebrow">Pilot costing</p>
          <h2>What does one stretch cost?</h2>
          <p>Start with the hardware that is actually needed. Stickers and QR tags are cheap; crash-sensing units cost more and can wait for a second phase.</p>
          <div class="cost-slider">
            <div class="cost-slider__head">
              <span>Vehicles covered</span>
              <b><span data-cost-count>${fmtNumber(c.vehicles)}</span></b>
            </div>
            <input type="range" min="10" max="1000" step="10" value="${c.vehicles}" data-cost-vehicles aria-label="Vehicles covered" style="--fill:${Math.round(((c.vehicles - 10) / 990) * 100)}%">
            <div class="cost-slider__scale"><span>10</span><span>500</span><span>1,000</span></div>
            <div class="cost-presets">
              ${[100, 500, 1000].map((n) => `<button type="button" class="chip ${c.vehicles === n ? 'is-active' : ''}" data-action="cost-preset" data-value="${n}">${fmtNumber(n)}</button>`).join('')}
            </div>
          </div>
          <label class="switch-row switch-row--cost">
            <span class="switch"><input type="checkbox" data-cost-sensors ${c.sensors ? 'checked' : ''}><i></i></span>
            <span class="switch-row__copy"><b>Add crash-sensing units</b><small>₹2,010–₹3,530 per vehicle. More capable, more expensive, and needs field testing.</small></span>
          </label>
        </div>
        <div class="cost-result" id="cost-result">
          ${costResultHTML()}
          <div class="cost-cta">
            <a href="#demo" class="btn btn--ghost btn--tiny" data-view="demo">${icon('play')} Run a drill first</a>
            <a href="#impact" class="text-link" data-view="impact" data-scroll="roadmap">See the rollout ${icon('arrow-right')}</a>
          </div>
        </div>
      </section>`;
  };

  const chartHTML = () => {
    const drills = GL.store.state.drills.filter((d) => d.alertToAccept != null).slice(0, 8).reverse();
    if (!drills.length) {
      return `
        <div class="chart-empty">
          <span class="chart-empty__icon">${icon('chart')}</span>
          <p><b>No drill runs logged.</b> Run a crash in the sandbox, or load the sample design data.</p>
          <button class="btn btn--ghost btn--tiny" type="button" data-action="impact-seed">${icon('sparkle')} Load sample runs</button>
        </div>`;
    }
    const width = 760;
    const height = 240;
    const padL = 46;
    const padR = 16;
    const padT = 26;
    const padB = 44;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const max = 140;
    const y = (v) => padT + plotH - (Math.min(v, max) / max) * plotH;
    const gap = plotW / Math.max(drills.length, 1);
    const barW = Math.min(44, gap * 0.46);
    const targetY = y(120);
    return `
      <div class="drill-chart">
        <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Time from alert to hospital acceptance for recent demo runs">
          <g stroke="#8fa6b9" stroke-opacity=".12">
            ${[0, 40, 80, 120].map((v) => `<line x1="${padL}" x2="${width - padR}" y1="${y(v)}" y2="${y(v)}"/>`).join('')}
          </g>
          <g fill="#738a9d" font-size="9" font-family="JetBrains Mono, monospace" text-anchor="end">
            ${[0, 40, 80, 120].map((v) => `<text x="${padL - 8}" y="${y(v) + 3}">${v}s</text>`).join('')}
          </g>
          <line x1="${padL}" x2="${width - padR}" y1="${targetY}" y2="${targetY}" stroke="#40d9ad" stroke-opacity=".5" stroke-dasharray="5 6"/>
          <text x="${width - padR}" y="${targetY - 7}" fill="#40d9ad" font-size="9" font-family="JetBrains Mono, monospace" text-anchor="end" opacity=".8">TARGET 120s</text>
          ${drills.map((d, i) => {
            const cx = padL + gap * i + gap / 2;
            const h = Math.max(3, padT + plotH - y(d.alertToAccept));
            const good = d.alertToAccept <= 120;
            const hospital = GL.store.hospitalFor(d.hospital);
            return `
              <g>
                <rect x="${cx - barW / 2}" y="${y(d.alertToAccept)}" width="${barW}" height="${h}" rx="${Math.min(6, barW / 3)}" fill="${good ? '#f2c14e' : '#ff5566'}" opacity="${good ? '.82' : '.8'}"/>
                <rect x="${cx - barW / 2}" y="${y(d.alertToAccept)}" width="${barW}" height="3" rx="1.5" fill="${good ? '#ffdf90' : '#ff9aa4'}"/>
                <text x="${cx}" y="${y(d.alertToAccept) - 7}" fill="${good ? '#f2c14e' : '#ff8a95'}" font-size="9.5" font-family="JetBrains Mono, monospace" text-anchor="middle">${Math.round(d.alertToAccept)}s</text>
                <text x="${cx}" y="${height - 22}" fill="#9fb3c4" font-size="8.5" font-family="JetBrains Mono, monospace" text-anchor="middle">${esc(hospital.shortName.toUpperCase())}</text>
                <text x="${cx}" y="${height - 9}" fill="#5f7487" font-size="8" font-family="JetBrains Mono, monospace" text-anchor="middle">${d.sample ? 'SAMPLE' : 'DEMO'} ${i + 1}</text>
              </g>`;
          }).join('')}
          <line x1="${padL}" x2="${width - padR}" y1="${padT + plotH}" y2="${padT + plotH}" stroke="#8fa6b9" stroke-opacity=".18"/>
        </svg>
      </div>`;
  };

  const drillRows = (drills) => drills.map((d) => {
    const hospital = GL.store.hospitalFor(d.hospital);
    const crashOk = d.crashToAlert != null && d.crashToAlert <= 60;
    const acceptOk = d.alertToAccept != null && d.alertToAccept <= 120;
    return `
      <tr>
        <td class="mono">${U.fmtDate(d.at)}</td>
        <td>${esc(d.trigger)}</td>
        <td><span class="table-hospital"><i style="--hosp:${hospital.colour}"></i>${esc(hospital.shortName)}</span></td>
        <td class="mono ${d.crashToAlert != null && !crashOk ? 'is-over' : ''}">${d.crashToAlert == null ? '—' : esc(U.fmtSecs(d.crashToAlert))}</td>
        <td class="mono ${d.alertToAccept != null && !acceptOk ? 'is-over' : ''}">${d.alertToAccept == null ? '—' : esc(U.fmtSecs(d.alertToAccept))}</td>
        <td class="mono">${d.passengers || '—'}</td>
        <td><span class="tag tag--tiny ${d.sample ? '' : 'tag--green'}">${d.sample ? 'sample' : 'demo'}</span></td>
      </tr>`;
  }).join('');

  const drillTable = (drills) => `
    <div class="table-scroll">
      <table class="drill-table">
        <thead><tr><th>When</th><th>Trigger</th><th>Hospital</th><th>Crash → alert</th><th>Alert → accepted</th><th>People</th><th>Source</th></tr></thead>
        <tbody>${drillRows(drills)}</tbody>
      </table>
    </div>`;

  const FIELD_NOTES = `# Setu field notes

Role: [e.g. trauma nurse, ambulance driver, road-safety officer]
Place: [city, hospital level]
Date: [YYYY-MM-DD]
Conditions: [shift, road type, weather]
Quote: "[their words, verbatim]"
Context: [what happened just before]
Consent to share: [yes/no]
`;

  const protocolCSV = () => {
    const rows = [['drill_id', 'method', 'condition', 'time_to_first_contact_s', 'hospital_contacted', 'info_complete', 'notes']];
    for (let i = 1; i <= 10; i++) {
      rows.push([i, i % 2 ? 'manual' : 'app', '', '', '', '', '']);
    }
    return rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  };

  const sourcesCard = () => `
    <section class="card sources-card" aria-label="Linked sources">
      <div class="section-head">
        <div><p class="eyebrow">Sources</p><h2>Check the numbers yourself.</h2></div>
        <span class="tag">external links</span>
      </div>
      <ul class="source-list">
        <li><a href="https://morth.nic.in/" target="_blank" rel="noopener">MoRTH · Road Accidents in India 2024</a><span>Ministry of Road Transport &amp; Highways</span></li>
        <li><a href="https://112.gov.in/" target="_blank" rel="noopener">112 · India's emergency response</a><span>ERSS single emergency number</span></li>
        <li><a href="https://morth.nic.in/" target="_blank" rel="noopener">PM RAHAT · cashless road accident treatment</a><span>MoRTH scheme information</span></li>
        <li><a href="https://pubmed.ncbi.nlm.nih.gov/?term=shock+index+trauma+review" target="_blank" rel="noopener">Shock-index literature</a><span>PubMed search, not a single paper</span></li>
      </ul>
      <p class="drill-note">${icon('info')} Links point to official home pages or a literature search. The app only shows figures it can source.</p>
    </section>`;

  const fieldNotesCard = () => `
    <section class="card fieldnotes-card" id="fieldnotes">
      <div class="section-head">
        <div><p class="eyebrow">Field notes</p><h2>One quote, honestly sourced.</h2></div>
        <button class="btn btn--ghost btn--tiny" type="button" data-action="impact-fieldnotes">${icon('download')} Export template</button>
      </div>
      <p>Template for a trauma nurse, ambulance driver or road-safety officer interview. Fill the blanks; never invent a quote.</p>
      <pre class="fieldnotes-template">${esc(FIELD_NOTES)}</pre>
    </section>`;

  const protocolCard = () => `
    <section class="card protocol-card">
      <div class="section-head">
        <div><p class="eyebrow">Protocol</p><h2>10 mock drills, manual vs app.</h2></div>
        <button class="btn btn--ghost btn--tiny" type="button" data-action="impact-protocol">${icon('download')} Export protocol CSV</button>
      </div>
      <p>Table-top or parked-car drills only. <b>Never stage a real crash.</b> Five manual-call runs and five app runs, alternating, with the same scenario card.</p>
      <ol class="protocol-steps">
        <li>Brief the team and mark the route as a drill.</li>
        <li>A confederate reads the same scenario card for every run.</li>
        <li>Manual: call 112 (or simulate it) and read the card. Record time to first contact and how much information got through.</li>
        <li>App: enter the same card and record time to hospital acceptance.</li>
        <li>Note conditions (day/night, network, device) and every failure.</li>
      </ol>
      <p class="drill-note">${icon('info')} The exported CSV has 10 numbered rows (5 manual, 5 app) with empty measurement columns: the protocol is a template, not fabricated results.</p>
    </section>`;

  /* Handshake-time histogram + per-hospital breakdown. */
  const analyticsHTML = () => {
    const drills = GL.store.state.drills.filter((d) => d.alertToAccept != null);
    const buckets = [[0, 20], [20, 40], [40, 60], [60, 90], [90, 120], [120, Infinity]];
    const counts = buckets.map(([lo, hi]) => drills.filter((d) => d.alertToAccept >= lo && d.alertToAccept < hi).length);
    const max = Math.max(1, ...counts);
    const histogram = buckets.map(([lo, hi], i) => `
      <div class="hist-col">
        <span class="hist-count">${counts[i]}</span>
        <i class="hist-bar ${hi <= 120 ? 'is-good' : 'is-over'}" style="height:${Math.max(3, (counts[i] / max) * 100)}%"></i>
        <small>${lo}${hi === Infinity ? '+' : '-' + hi}</small>
      </div>`).join('');
    const hospitals = [...new Set(GL.store.state.drills.map((d) => d.hospital))]
      .map((id) => {
        const rows = GL.store.state.drills.filter((d) => d.hospital === id && d.alertToAccept != null);
        return { name: GL.store.hospitalFor(id).shortName, n: rows.length, median: GL.store.median(rows.map((d) => d.alertToAccept)) };
      })
      .filter((row) => row.n)
      .sort((a, b) => (a.median || 0) - (b.median || 0));
    const table = hospitals.map((row) => `
      <div class="breakdown-row">
        <b>${esc(row.name)}</b>
        <span>${row.n} run${row.n === 1 ? '' : 's'}</span>
        <span class="mono">${row.median == null ? '—' : esc(U.fmtSecs(row.median))}</span>
      </div>`).join('');
    return `
      <div class="drill-analytics">
        <div class="analytics-block">
          <p class="eyebrow">Alert → accepted · seconds</p>
          <div class="histogram" role="img" aria-label="Histogram of alert to acceptance times">${histogram}</div>
        </div>
        <div class="analytics-block">
          <p class="eyebrow">By hospital · median accept</p>
          <div class="breakdown">${table || '<p class="hint">No accepted handshakes yet.</p>'}</div>
        </div>
      </div>`;
  };

  const tableHTML = () => {
    const all = GL.store.state.drills;
    if (!all.length) {
      return `<div class="table-empty">${icon('clipboard')} No runs yet. Accepted handshakes are saved here automatically.</div>`;
    }
    const real = all.filter((d) => !d.sample).slice(0, 8);
    const sample = all.filter((d) => d.sample).slice(0, 8);
    return `
      <div class="drill-group">
        <div class="drill-group__head"><span class="tag tag--green">your runs</span><b>${all.filter((d) => !d.sample).length}</b><span class="drill-group__hint">logged in this browser</span></div>
        ${real.length ? drillTable(real) : `<div class="table-empty">${icon('clipboard')} No accepted handshakes yet. Run a crash in the sandbox.</div>`}
      </div>
      <div class="drill-group">
        <div class="drill-group__head"><span class="tag">sample</span><b>${all.filter((d) => d.sample).length}</b><span class="drill-group__hint">seeded design data, never counted as your results</span></div>
        ${sample.length ? drillTable(sample) : `<div class="table-empty">No sample runs loaded.</div>`}
      </div>`;
  };

  const render = () => {
    const s = GL.store.state;
    const selected = selectedEvidence();
    const summary = GL.store.drillSummary();
    const onTarget = summary.medianCrashToAlert != null && summary.medianCrashToAlert <= 60;
    const acceptTarget = summary.medianAlertToAccept != null && summary.medianAlertToAccept <= 120;

    return `
    <div class="view view--impact">
      <div class="page-heading">
        <div>
          <p class="eyebrow"><span class="dot dot--gold"></span> Evidence · outcomes</p>
          <h1>The point is not a dashboard.<br>It is a family told sooner.</h1>
          <p>Numbers from India's roads, a drill log that shows its failures, and a deliberately small pilot plan. No inflated claims.</p>
        </div>
        <div class="page-heading__meta">
          <span class="mono demo-date">MoRTH · 2024</span>
          <a href="#demo" class="btn btn--primary btn--sm" data-view="demo">${icon('play')} Run a drill</a>
        </div>
      </div>

      <div class="impact-stats">
        <article class="impact-stat impact-stat--big">
          <div class="impact-stat__top"><span class="stat-icon">${icon('heart')}</span><span class="tag tag--tiny">MoRTH 2024</span></div>
          <p class="impact-stat__value" data-count="177175">0</p>
          <p class="impact-stat__label">road deaths in India, 2024</p>
          <div class="impact-stat__foot"><span class="mono">≈ 485 a day</span><span class="mono">≈ 20 an hour</span><span class="mono">1 every 3 min</span></div>
        </article>
        <article class="impact-stat">
          <div class="impact-stat__top"><span class="stat-icon">${icon('route')}</span><span class="tag tag--tiny">highway gap</span></div>
          <p class="impact-stat__value"><span data-count="36.6" data-decimals="1">0</span><span class="impact-stat__pct">%</span></p>
          <p class="impact-stat__label">of deaths happened on National Highways</p>
          <div class="highway-vis"><i style="width:36.6%"></i><span>2.1% of road length</span></div>
        </article>
        <article class="impact-stat">
          <div class="impact-stat__top"><span class="stat-icon">${icon('bike')}</span><span class="tag tag--tiny">largest group</span></div>
          <p class="impact-stat__value"><span data-count="46.2" data-decimals="1">0</span><span class="impact-stat__pct">%</span></p>
          <p class="impact-stat__label">were two-wheeler riders or pillion passengers</p>
          <div class="impact-stat__foot"><span>Nearly half of all road deaths.</span></div>
        </article>
      </div>

      <div class="evidence-row">
        <section class="card evidence-chart-card">
          <div class="section-head">
            <div><p class="eyebrow">Evidence file</p><h2>Who dies on Indian roads?</h2></div>
            <span class="mono card__meta">% OF 2024 DEATHS</span>
          </div>
          <div class="evidence-list">
            ${D.roadUsers.map((row) => `
              <button class="evidence-item ${row.key === selected.key ? 'is-active' : ''}" type="button" data-action="impact-evidence" data-key="${row.key}" aria-pressed="${row.key === selected.key}">
                <span class="evidence-item__icon">${icon(row.icon)}</span>
                <span class="evidence-item__label">${esc(row.label)}</span>
                <span class="evidence-item__bar"><i style="width:${row.value * 2}%"></i></span>
                <b>${row.value}%</b>
              </button>`).join('')}
          </div>
          <div class="evidence-source">${icon('info')} Source: ${esc(D.evidence.source)}. Figures rounded.</div>
        </section>

        <aside class="card evidence-detail">
          <div class="evidence-detail__head">
            <p class="eyebrow">Case file · ${esc(selected.key)}</p>
            <span class="evidence-detail__icon">${icon(selected.icon)}</span>
          </div>
          <p class="evidence-detail__big">${selected.value}<span>%</span></p>
          <h3>${esc(selected.headline)}</h3>
          <p>${esc(selected.detail)}</p>
          ${selected.scenario ? `
            <button class="btn btn--ghost btn--block" type="button" data-action="impact-case" data-key="${selected.key}">
              ${icon('play')} Try this case in the demo ${icon('arrow-right')}
            </button>` : `
            <a class="btn btn--ghost btn--block" href="#demo" data-view="demo">${icon('play')} Build your own case ${icon('arrow-right')}</a>`}
          <div class="evidence-detail__foot">${icon('shield')} Every share is a person with a family.</div>
        </aside>
      </div>

      <section class="card drill-lab">
        <div class="section-head">
          <div><p class="eyebrow">The honest test</p><h2>Time the handshake, not the story.</h2></div>
          <div class="drill-lab__actions">
            <button class="btn btn--ghost btn--tiny" type="button" data-action="impact-export">${icon('download')} CSV</button>
            <button class="btn btn--ghost btn--tiny" type="button" data-action="impact-clear">${icon('trash')} Clear</button>
          </div>
        </div>
        <div class="impact-metrics">
          <div class="impact-metric">
            <span class="impact-metric__label">Median crash → alert</span>
            <p>${summary.medianCrashToAlert == null ? '—' : esc(U.fmtSecs(summary.medianCrashToAlert))}</p>
            <span class="target-pill ${onTarget ? 'is-good' : 'is-over'}">${onTarget ? icon('check') : icon('alert')} target &lt; 60s</span>
          </div>
          <div class="impact-metric">
            <span class="impact-metric__label">Median alert → accepted</span>
            <p>${summary.medianAlertToAccept == null ? '—' : esc(U.fmtSecs(summary.medianAlertToAccept))}</p>
            <span class="target-pill ${acceptTarget ? 'is-good' : 'is-over'}">${acceptTarget ? icon('check') : icon('alert')} target &lt; 120s</span>
          </div>
          <div class="impact-metric">
            <span class="impact-metric__label">On-target alerts</span>
            <p>${summary.totalTimed ? summary.underTarget + '<span class="impact-metric__slash"> / ' + summary.totalTimed + '</span>' : '—'}</p>
            <span class="target-pill is-neutral">${icon('activity')} last ${summary.totalTimed || 0} timed runs</span>
          </div>
          <div class="impact-metric">
            <span class="impact-metric__label">Demo runs this browser</span>
            <p>${s.stats.runs}</p>
            <span class="target-pill is-neutral">${icon('clock')} ${s.stats.cancelled} cancelled · ${s.stats.failed} escalated</span>
          </div>
        </div>
        <div class="chart-head">
          <span class="mono">ALERT → ACCEPTANCE · LAST 8 RUNS</span>
          <div class="chart-legend"><span><i class="legend-bar legend-bar--gold"></i> within 120s</span><span><i class="legend-bar legend-bar--red"></i> over target</span><span><i class="legend-bar legend-bar--line"></i> target</span></div>
        </div>
        ${chartHTML()}
        ${analyticsHTML()}
        ${tableHTML()}
        <p class="drill-note">${icon('info')} These times measure clicks in this sandbox, not real emergency response. Sample runs are labelled; only accepted handshakes are logged automatically.${GL.backend && GL.backend.isLive() ? ' <b>Connected to Supabase:</b> demo drills also sync to <code>drill_logs</code> and reload here from other devices (CSV export uses this merged log).' : ''}</p>
      </section>

      ${sourcesCard()}
      ${fieldNotesCard()}
      ${protocolCard()}

      ${costCard()}

      <section class="card roadmap-card" id="roadmap">
        <div class="section-head">
          <div><p class="eyebrow">Rollout</p><h2>Small on purpose.</h2></div>
          <span class="tag">one road · one hospital · one crew</span>
        </div>
        <div class="roadmap">
          ${D.roadmap.map((step, i) => `
            <div class="roadmap-step ${i === 0 ? 'is-first' : ''}">
              <span class="roadmap-step__node">${String(i + 1).padStart(2, '0')}</span>
              <span class="roadmap-step__icon">${icon(step.icon)}</span>
              <div class="roadmap-step__copy">
                <span class="mono">${esc(step.phase)}</span>
                <h3>${esc(step.title)}</h3>
                <p>${esc(step.text)}</p>
              </div>
              <span class="tag tag--tiny">${esc(step.status)}</span>
            </div>`).join('')}
        </div>
        <div class="roadmap-foot">
          <p>${icon('shield')} Consent-first, opt-in cards. The pilot is a research question, not a product launch.</p>
          <a href="#overview" data-view="overview" class="text-link">Back to the mission ${icon('arrow-right')}</a>
        </div>
      </section>

      <div class="callout-grid">
        <article class="card callout-card">
          <p class="eyebrow">What this proves</p>
          <h3>A faster, clearer handshake is buildable.</h3>
          <ul class="check-list check-list--small">
            <li>${icon('check')} The card can travel before the patient</li>
            <li>${icon('check')} Auto-pass makes a silent hospital harmless</li>
            <li>${icon('check')} An unknown victim can still have a record</li>
            <li>${icon('check')} Every run leaves a measurable trail</li>
          </ul>
        </article>
        <article class="card callout-card callout-card--caution">
          <p class="eyebrow">What it does not prove</p>
          <h3>This is a coordination layer, not care.</h3>
          <ul class="check-list check-list--small">
            <li>${icon('x')} It cannot diagnose, treat or replace a clinician</li>
            <li>${icon('x')} It cannot see hidden internal bleeding</li>
            <li>${icon('x')} It cannot guarantee an ambulance is available</li>
            <li>${icon('x')} It cannot fix a road, a helmet or a driver</li>
          </ul>
        </article>
      </div>

      <div class="fine-print">
        <span>${icon('info')} Evidence: ${esc(D.evidence.source)}. ${esc(D.evidence.sourceNote)}</span>
        <span>Setu is a design concept, not a medical device or emergency service.</span>
      </div>
    </div>`;
  };

  const syncCost = () => {
    const cnt = document.querySelector('[data-cost-count]');
    if (cnt) cnt.textContent = fmtNumber(GL.store.state.cost.vehicles);
    const slider = document.querySelector('[data-cost-vehicles]');
    if (slider) slider.style.setProperty('--fill', Math.round(((Number(slider.value) - 10) / 990) * 100) + '%');
    const host = document.getElementById('cost-result');
    if (host) {
      const actions = host.querySelector('.cost-cta');
      host.innerHTML = costResultHTML() + (actions ? actions.outerHTML : '');
    }
    document.querySelectorAll('.cost-presets .chip').forEach((chip) => {
      chip.classList.toggle('is-active', Number(chip.dataset.value) === Number(GL.store.state.cost.vehicles));
    });
  };

  const clearDrills = () => {
    GL.modal.open(`
      <div class="modal-hero modal-hero--red">
        <span class="modal-hero__icon">${icon('trash')}</span>
        <div><p class="eyebrow">Clear drill log</p><h2 id="modal-title">Delete every run?</h2><p>Sample and demo drill times in this browser will be removed. The medical card and current scenario stay.</p></div>
      </div>
      <div class="modal-body"><div class="modal-actions">
        <button class="btn btn--ghost" type="button" data-close-modal>Keep the log</button>
        <button class="btn btn--danger" type="button" data-action="impact-clear-confirm">${icon('trash')} Clear log</button>
      </div></div>`, { label: 'Clear drill log', className: 'modal--medium' });
  };

  Object.assign(GL.actions, {
    'impact-evidence': (data) => {
      GL.store.state.impactSelected = data.key;
      GL.render();
    },
    'impact-case': (data) => {
      const scenarioKey = { rider: 'rider', walker: 'walker', family: 'family' }[data.key];
      if (scenarioKey && GL.store.applyPreset(scenarioKey)) {
        GL.navigate('demo');
        GL.toast(`Loaded the ${D.presets[scenarioKey].name} scenario.`, { type: 'info', duration: 2800 });
      } else {
        GL.navigate('demo');
      }
    },
    'impact-export': () => {
      GL.store.exportDrillsCSV();
    },
    'impact-fieldnotes': () => {
      U.downloadFile('goldenlink-field-notes.md', FIELD_NOTES, 'text/markdown;charset=utf-8');
    },
    'impact-protocol': () => {
      U.downloadFile('goldenlink-mock-drill-protocol.csv', protocolCSV(), 'text/csv;charset=utf-8');
    },
    'impact-clear': () => clearDrills(),
    'impact-clear-confirm': () => {
      GL.modal.close();
      GL.store.clearDrills();
    },
    'impact-seed': () => {
      GL.store.seedDrills();
      GL.render();
      GL.toast('Sample drill runs restored. They are labelled.', { type: 'info' });
    },
    'cost-preset': (data) => {
      GL.store.setCost({ vehicles: Number(data.value) });
      GL.render();
    }
  });

  GL.views = GL.views || {};
  GL.views.impact = {
    render,
    syncCost
  };
})(window.GL = window.GL || {});
