/* GoldenLink — triage console */
(function (GL) {
  'use strict';
  const U = GL.util;
  const D = GL.data;
  const { esc, icon } = U;

  const LEVEL_COPY = {
    RED: { title: 'Critical', sub: 'Act now · call 112', tone: 'red', icon: 'alert' },
    AMBER: { title: 'Urgent', sub: 'Rapid medical review', tone: 'amber', icon: 'clock' },
    GREEN: { title: 'Stable', sub: 'No warning signs entered', tone: 'green', icon: 'check-circle' },
    UNCHECKED: { title: 'Not checked', sub: 'Add what you can see', tone: 'muted', icon: 'activity' }
  };

  const obsTile = (field, title, text, iconName) => {
    const t = GL.store.state.triage;
    return `
      <label class="obs obs--${field} ${t[field] ? 'is-on' : ''}">
        <input type="checkbox" data-bind="triage.${field}">
        <span class="obs__icon">${icon(iconName)}</span>
        <span class="obs__copy"><b>${esc(title)}</b><small>${esc(text)}</small></span>
        <span class="obs__check">${icon('check')}</span>
      </label>`;
  };

  const resultInner = () => {
    const t = GL.store.state.triage;
    const a = GL.store.assess();
    const meta = LEVEL_COPY[a.level];
    const hospital = GL.store.hospitalFor(GL.store.state.hospitalId);
    const notice = t.noticeSent ? GL.store.state.notices.find((n) => n.id === t.noticeSent) : null;
    const siPct = a.si == null ? 0 : Math.min(100, (a.si / 1.4) * 100);
    const checked = a.level !== 'UNCHECKED';
    return `
      <div class="result-head">
        <div><p class="eyebrow">Live estimate</p><h2>Severity</h2></div>
        <span class="status-inline"><span class="dot dot--live"></span> demo rules</span>
      </div>
      <div class="triage-level triage-level--${meta.tone}">
        <span class="triage-level__icon">${icon(meta.icon)}</span>
        <div class="triage-level__copy">
          <b>${a.level === 'UNCHECKED' ? '—' : esc(a.level)}</b>
          <span>${esc(meta.title)} · ${esc(meta.sub)}</span>
        </div>
        <span class="triage-level__tag">${a.level === 'UNCHECKED' ? 'start here' : a.level === 'RED' ? 'immediate' : a.level === 'AMBER' ? 'urgent' : 'observe'}</span>
      </div>

      <div class="si-block">
        <div class="si-block__head">
          <span>Shock index <small>HR ÷ systolic BP</small></span>
          <b>${a.si == null ? '—' : a.si.toFixed(2)}</b>
        </div>
        <div class="si-track ${a.si != null && a.si >= 1 ? 'is-red' : a.si != null && a.si > 0.7 ? 'is-amber' : ''}">
          <span class="si-track__zone si-track__zone--amber"></span>
          <span class="si-track__zone si-track__zone--red"></span>
          <i style="width:${siPct}%"></i>
          <span class="si-mark si-mark--amber" style="left:50%"></span>
          <span class="si-mark si-mark--red" style="left:71.4%"></span>
        </div>
        <div class="si-block__scale"><span>0.5</span><span>0.7</span><span>1.0</span><span>1.4</span></div>
        <p class="si-block__note">${a.child ? 'The adult shock index is not used for children under 16.' : a.si == null ? 'Add both pulse and systolic BP to calculate.' : 'One reading is a prompt, not a diagnosis. A clinician decides.'}</p>
      </div>

      <div class="do-now">
        <h3>Do now</h3>
        <ul>
          ${a.advice.map((item) => `
            <li class="do-now__item do-now__item--${item.tone}">
              <span>${icon(item.icon)}</span><p>${esc(item.text)}</p>
            </li>`).join('')}
        </ul>
      </div>

      <div class="blood-ready ${a.bloodNeed ? 'is-needed' : ''}">
        <span class="blood-ready__icon">${icon('droplet')}</span>
        <div><b>${a.bloodNeed ? 'Emergency O− likely' : 'Type & cross-match'}</b><small>${a.bloodNeed ? 'Tell the hospital blood bank. Send a sample for typing.' : 'Blood group unknown? O− remains the emergency fallback.'}</small></div>
        <span class="mono">${hospital.bloodBank['O−']} u</span>
      </div>

      <div class="triage-dest">
        <label class="field field--flush">
          <span>Send pre-arrival notice to</span>
          <select data-bind="hospitalId" data-sync="triage">
            ${D.hospitals.filter((h) => h.trauma).map((h) => `<option value="${h.id}" ${h.id === hospital.id ? 'selected' : ''}>${esc(h.name)} · ${esc(h.levelShort)}</option>`).join('')}
          </select>
        </label>
      </div>

      ${notice ? `
        <div class="notice-sent">
          <span>${icon('check-circle')}</span>
          <p><b>Sent to ${esc(GL.store.hospitalFor(notice.hospitalId).shortName)}.</b> ${esc(notice.level)} pre-arrival notice for ${esc(notice.name)}. Check the hospital desk for acknowledgement.</p>
          <a href="#hospital" data-view="hospital" class="text-link">Open desk ${icon('arrow-right')}</a>
        </div>` : ''}

      <div class="result-actions">
        <button class="btn btn--primary btn--block" type="button" data-action="triage-notice" ${checked ? '' : 'disabled'}>${icon('send')} Notify ${esc(hospital.shortName)}</button>
        <div class="result-actions__row">
          <button class="btn btn--ghost" type="button" data-action="triage-attach" ${checked ? '' : 'disabled'}>${icon('clipboard')} Attach to card</button>
          <button class="btn btn--ghost" type="button" data-action="triage-reset" ${checked ? '' : 'disabled'}>${icon('refresh')} Reset</button>
        </div>
      </div>
      <p class="result-foot">${icon('info')} Demo rules, not clinically validated. In a real emergency, call 112 first.</p>`;
  };

  const historyHTML = () => {
    const history = GL.store.state.triage.history;
    if (!history.length) return '';
    return `
      <section class="card triage-history">
        <div class="section-head section-head--compact">
          <div><p class="eyebrow">This session</p><h2>Pre-arrival notices sent.</h2></div>
          <span class="tag">${history.length}</span>
        </div>
        <div class="triage-history__list">
          ${history.map((h) => `
            <div class="triage-history__row">
              <span class="level-badge level-badge--${h.level.toLowerCase()}">${icon('activity')} ${esc(h.level)}</span>
              <span class="triage-history__name">${esc(h.name)}</span>
              <span class="mono">${esc(h.hospital)}</span>
              <span class="triage-history__time">${U.relative(h.at)}</span>
            </div>`).join('')}
        </div>
      </section>`;
  };

  const render = () => {
    const t = GL.store.state.triage;
    const people = GL.store.state.scenario.passengers;
    const a = GL.store.assess();
    return `
    <div class="view view--triage">
      <div class="page-heading">
        <div>
          <p class="eyebrow"><span class="dot dot--gold"></span> Prepare · severity</p>
          <h1>A phone cannot see inside.<br>So we check twice.</h1>
          <p>First what a bystander can see. Then what the crew measures. The shock index is one early warning of serious blood loss — one input into a human decision.</p>
        </div>
        <div class="page-heading__meta">
          <span class="mono demo-date">DEMO RULES · NOT CLINICAL</span>
        </div>
      </div>

      <div class="triage-grid">
        <div class="triage-form">
          <section class="card form-card">
            <div class="form-card__head">
              <div><p class="eyebrow">Who are we checking?</p><h2>Two-stage triage</h2></div>
              <span class="tag tag--amber">demo</span>
            </div>

            <div class="patient-quick">
              <span class="patient-quick__label">${icon('clipboard')} Load from the crash card</span>
              <div class="patient-chips">
                ${people.map((p, i) => `
                  <button class="patient-chip ${Number(t.passengerIndex) === i ? 'is-active' : ''}" type="button" data-action="triage-load" data-index="${i}">
                    <span>${esc(U.initials(p.name))}</span>${esc(U.firstName(p.name))}<small>${esc(p.bloodGroup)}</small>
                  </button>`).join('')}
              </div>
            </div>

            <section class="form-section">
              <div class="form-section__title"><span>01</span><div><h3>The person</h3><p>Age changes how the rules are read.</p></div></div>
              <div class="field-grid field-grid--3">
                <label class="field"><span>Name or label</span><input type="text" data-bind="triage.name" value="${esc(t.name)}" placeholder="Unnamed person"></label>
                <label class="field"><span>Age</span><input type="number" min="0" max="120" data-bind="triage.age" value="${esc(t.age)}" placeholder="e.g. 22"></label>
                <label class="field"><span>Sex</span>
                  <select data-bind="triage.sex">
                    ${['Female', 'Male', 'Non-binary', 'Unknown'].map((v) => `<option ${v === t.sex ? 'selected' : ''}>${v}</option>`).join('')}
                  </select>
                </label>
              </div>
            </section>

            <section class="form-section">
              <div class="form-section__title"><span>02</span><div><h3>Stage one · what a bystander sees</h3><p>Tick only what is clearly true. “Not sure” is a valid answer — leave it unticked.</p></div></div>
              <div class="obs-grid">
                ${obsTile('q1', 'Not awake or answering', 'Unresponsive, confused, or cannot be roused.', 'person')}
                ${obsTile('q2', 'Not breathing normally', 'Gasping, silent, or struggling for air.', 'heart')}
                ${obsTile('q3', 'Heavy bleeding', 'Blood that soaks through cloth or will not stop.', 'droplet')}
                ${obsTile('q4', 'High-speed hit or rollover', 'Vehicle badly crushed, thrown rider, or ejection.', 'car')}
              </div>
            </section>

            <section class="form-section">
              <div class="form-section__title"><span>03</span><div><h3>Stage two · what the crew measures</h3><p>Optional, if a pulse oximeter or BP cuff is available.</p></div></div>
              <div class="vitals-grid">
                <label class="vital"><span>Heart rate</span><input type="number" min="0" max="300" data-bind="triage.hr" value="${esc(t.hr)}" placeholder="e.g. 128"><i>bpm</i></label>
                <label class="vital"><span>Systolic BP</span><input type="number" min="0" max="300" data-bind="triage.sbp" value="${esc(t.sbp)}" placeholder="e.g. 90"><i>mmHg</i></label>
                <label class="vital"><span>Respiratory rate</span><input type="number" min="0" max="80" data-bind="triage.rr" value="${esc(t.rr)}" placeholder="e.g. 28"><i>/min</i></label>
                <label class="vital"><span>SpO₂</span><input type="number" min="0" max="100" data-bind="triage.spo2" value="${esc(t.spo2)}" placeholder="e.g. 94"><i>%</i></label>
              </div>
              <div class="si-inline">
                <span>${icon('activity')} Shock index</span>
                <b data-si-inline>${a.si == null ? '—' : a.si.toFixed(2)}</b>
                <small>${a.child ? 'not used for children' : 'HR ÷ systolic BP · above 1.0 needs attention'}</small>
              </div>
              <div class="triage-disclaimer">${icon('alert')} A phone cannot see inside an injured body. These are demo rules, not a diagnosis. A doctor decides treatment and how much blood.</div>
            </section>

            <div class="form-card__foot">
              <span>${icon('info')} Tap the right panel to send a notice${people.length ? ` for ${esc(U.firstName(people[t.passengerIndex]?.name || 'the patient'))}` : ''}.</span>
              <button class="text-link text-link--button" type="button" data-action="triage-reset">${icon('refresh')} Start over</button>
            </div>
          </section>

          ${historyHTML()}
        </div>

        <aside class="triage-side">
          <div class="side-sticky">
            <section class="card triage-result" id="triage-result" aria-live="polite">
              ${resultInner()}
            </section>
            <div class="card triage-note-card">
              <div class="triage-note-card__head">${icon('shield')} A safety line</div>
              <p>No warning signs does <b>not</b> mean no injury. Adrenaline, age and medication can hide blood loss. If anything feels wrong, call 112.</p>
            </div>
          </div>
        </aside>
      </div>

      <section class="triage-explain">
        <article class="card explain-card">
          <span class="explain-card__num">01</span>
          <span class="explain-card__icon">${icon('eye')}</span>
          <h3>What can be seen</h3>
          <p>Awake? Breathing? Bleeding? These need no equipment and no training beyond what a caller can be asked. They catch the obvious emergencies fast.</p>
        </article>
        <article class="card explain-card">
          <span class="explain-card__num">02</span>
          <span class="explain-card__icon">${icon('activity')}</span>
          <h3>A number, not a verdict</h3>
          <p>Heart rate divided by systolic blood pressure. A shock index above 1.0 can signal hidden blood loss before BP visibly falls. It can also mislead.</p>
        </article>
        <article class="card explain-card">
          <span class="explain-card__num">03</span>
          <span class="explain-card__icon">${icon('hospital')}</span>
          <h3>A human decides</h3>
          <p>The hospital receives a level and the notes behind it. It also receives what we do <em>not</em> know: unknown blood group, unverified history, a phone that cannot see inside.</p>
        </article>
      </section>

      <div class="demo-foot">
        <p>${icon('info')} Shock index is for adults and can mislead — for example with some heart medicines. This page is a design demo, not clinical guidance.</p>
        <span class="mono">NOT A MEDICAL DEVICE</span>
      </div>
    </div>`;
  };

  const sync = () => {
    const host = document.getElementById('triage-result');
    if (!host) return;
    host.innerHTML = resultInner();
    document.querySelectorAll('.obs input[data-bind^="triage."]').forEach((input) => {
      input.closest('.obs')?.classList.toggle('is-on', input.checked);
    });
    const a = GL.store.assess();
    document.querySelectorAll('[data-si-inline]').forEach((node) => {
      node.textContent = a.si == null ? '—' : a.si.toFixed(2);
    });
  };

  Object.assign(GL.actions, {
    'triage-load': (data) => {
      const index = Number(data.index);
      if (GL.store.useTriagePassenger(index)) {
        GL.render();
        GL.toast(`Loaded ${U.firstName(GL.store.state.scenario.passengers[index].name)} into triage.`, { type: 'info', duration: 2400 });
      }
    },
    'triage-notice': () => {
      const notice = GL.store.addNotice();
      if (notice) {
        GL.render();
        window.setTimeout(() => {
          document.getElementById('triage-result')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 80);
      }
    },
    'triage-attach': () => {
      GL.store.attachAssessment();
      sync();
    },
    'triage-reset': () => {
      GL.store.resetTriage();
      GL.render();
    }
  });

  GL.views = GL.views || {};
  GL.views.triage = {
    render,
    mounted() {
      sync();
    },
    sync
  };
})(window.GL = window.GL || {});
