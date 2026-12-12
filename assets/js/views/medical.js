/* Setu — medical ID */
(function (GL) {
  'use strict';
  const U = GL.util;
  const D = GL.data;
  const { esc, icon } = U;

  /* Opaque card ID only: no name, blood group or other health data in the QR. */
  const qrPayload = (p) =>
    `https://goldenlink.demo/id/${encodeURIComponent(p.id || 'GL-0000')}`;

  const idCardHTML = () => {
    const p = GL.store.state.profile;
    const contact = p.contacts && p.contacts[0] ? p.contacts[0] : null;
    const comp = GL.store.profileCompleteness();
    const initials = U.initials(p.name);
    return `
      <div class="id-card" id="medical-card-preview">
        <div class="id-card__texture"></div>
        <div class="id-card__top">
          <span class="id-card__brand">
            <span class="id-card__mark">${GL.ui.brandMark}</span>
            <span><b>Setu</b><small>EMERGENCY MEDICAL ID</small></span>
          </span>
          <span class="id-card__chip" aria-hidden="true"><i></i><i></i><i></i></span>
        </div>
        <div class="id-card__body">
          <div class="id-card__person">
            <span class="id-card__avatar">${esc(initials)}</span>
            <div>
              <h3>${esc(p.name || 'Your name')}</h3>
              <p>${esc(p.age || '—')} yrs · ${esc(p.sex || '—')} · <span class="mono">${esc(p.id)}</span></p>
            </div>
          </div>
          <div class="id-card__blood">
            <span>BLOOD</span>
            <b>${esc(p.bloodGroup || '?')}</b>
          </div>
        </div>
        <div class="id-card__alerts">
          <div><span>Allergies</span><b class="${p.allergies && p.allergies !== 'None' ? 'is-alert' : ''}">${esc(p.allergies || 'None listed')}</b></div>
          <div><span>Medicines</span><b>${esc(p.medications || 'None listed')}</b></div>
          <div><span>Conditions</span><b>${esc(p.conditions || 'None listed')}</b></div>
        </div>
        <div class="id-card__note">${esc(p.notes || 'Add a note for responders.')}</div>
        <div class="id-card__ecg" aria-hidden="true">
          <svg viewBox="0 0 400 24" preserveAspectRatio="none"><path d="M0 14h70l8-8 7 16 8-8h40l7-10 8 20 7-10h55l8-6 7 12 6-6h42l7-9 8 18 7-9h75" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
        </div>
        <div class="id-card__foot">
          <div class="id-card__contact">
            <span>IN A CRASH, CALL</span>
            <b>${contact ? esc(contact.name) : 'Add a contact'}</b>
            <small>${contact ? esc(contact.relation) + ' · ' + esc(contact.phone) : 'An emergency contact is essential'}</small>
          </div>
          <div class="id-card__qr">
            <img data-medical-qr alt="QR code for this demo medical card" width="76" height="76">
            <span>SCAN · DEMO</span>
          </div>
        </div>
        <div class="id-card__footerline">
          <span><i class="id-card__dot"></i> Consent ${p.consent ? 'active' : 'paused'}</span>
          <span>${comp.pct}% COMPLETE</span>
          <span class="mono">${esc(p.id)}</span>
        </div>
      </div>`;
  };

  const completenessHTML = () => {
    const c = GL.store.profileCompleteness();
    const missing = [];
    const p = GL.store.state.profile;
    if (!p.allergies) missing.push('allergies');
    if (!p.medications) missing.push('medicines');
    if (!p.conditions) missing.push('conditions');
    if (!p.contacts || !p.contacts.length) missing.push('an emergency contact');
    return `
      <div class="completeness" id="medical-completeness">
        <div class="completeness__ring" style="--pct:${c.pct}%"><b>${c.pct}<small>%</small></b></div>
        <div class="completeness__copy">
          <b>${c.pct === 100 ? 'Card complete' : 'Make the card stronger'}</b>
          <p>${missing.length ? 'Add ' + esc(missing.slice(0, 2).join(' and ')) + '.' : 'A responder has what they need.'}</p>
        </div>
        <span class="tag ${c.pct === 100 ? 'tag--green' : 'tag--amber'}">${c.done}/${c.total}</span>
      </div>`;
  };

  const contactHTML = (contact, index) => `
    <div class="contact-card">
      <div class="contact-card__top">
        <span class="contact-avatar">${esc(U.initials(contact.name || 'Contact ' + (index + 1)))}</span>
        <label class="field field--flush">
          <span>Name</span>
          <input type="text" data-bind="profile.contacts.${index}.name" value="${esc(contact.name)}" placeholder="e.g. Lakshmi Kumar">
        </label>
        <button class="icon-btn icon-btn--small" type="button" data-action="medical-remove-contact" data-id="${esc(contact.id)}" aria-label="Remove contact">${icon('trash')}</button>
      </div>
      <div class="field-grid field-grid--2">
        <label class="field"><span>Relationship</span><input type="text" data-bind="profile.contacts.${index}.relation" value="${esc(contact.relation)}" placeholder="Mother, brother, friend"></label>
        <label class="field"><span>Phone</span><input type="tel" data-bind="profile.contacts.${index}.phone" value="${esc(contact.phone)}" placeholder="+91"></label>
      </div>
    </div>`;

  const backendStatus = () => (GL.backend ? GL.backend.status() : null);

  const saveState = () => {
    const s = GL.store.state;
    const b = backendStatus();
    const base = s.profile.updatedAt
      ? `<span class="saved-dot"></span> Saved ${U.relative(s.profile.updatedAt)} ${icon('check')}`
      : `<span class="saved-dot"></span> Stored in this browser ${icon('lock')}`;
    if (b && b.mode === 'supabase' && b.profileSyncedAt) {
      return base + ` · cloud ${U.relative(b.profileSyncedAt)}`;
    }
    return base;
  };

  const syncCardHTML = () => {
    const b = backendStatus();
    if (!b || b.mode === 'local') {
      return `
        <div class="consent-note">${icon('lock')} <span><b>Cloud sync is off.</b> This card lives only in this browser. Add your Supabase URL + anon key in <code>assets/js/config.js</code> (see <code>supabase/README.md</code>) to enable sign-in and encrypted cloud storage.</span></div>`;
    }
    if (!b.userEmail) {
      return `
        <div class="sync-card">
          <p class="sync-card__title">${icon('lock')} <b>Sync this card to Supabase</b></p>
          <p class="sync-card__copy">Sign in to store your card in Postgres under owner-only Row Level Security. Syncing happens only when <b>consent is on</b> above — and you can sign out or switch consent off any time.</p>
          <div class="field-grid field-grid--2">
            <label class="field"><span>Email</span><input type="email" id="gl-auth-email" autocomplete="username" placeholder="you@example.com"></label>
            <label class="field"><span>Password</span><input type="password" id="gl-auth-password" autocomplete="current-password" placeholder="••••••••"></label>
          </div>
          <div class="id-actions__row">
            <button class="btn btn--primary btn--tiny" type="button" data-action="auth-signin">${icon('check')} Sign in</button>
            <button class="btn btn--ghost btn--tiny" type="button" data-action="auth-signup">Create account</button>
          </div>
          <p class="sync-card__note">${icon('info')} Demo accounts only — use a throwaway email/password, never a real medical password.</p>
        </div>`;
    }
    return `
      <div class="sync-card">
        <p class="sync-card__title">${icon('check-circle')} <b>Cloud sync on</b> · ${esc(b.userEmail)}</p>
        <p class="sync-card__copy">${b.profileSyncedAt
          ? `Last synced ${esc(U.relative(b.profileSyncedAt))}. Edits sync automatically while consent is on.`
          : 'Not synced yet. Press sync to upload this card under your account.'}</p>
        <div class="id-actions__row">
          <button class="btn btn--primary btn--tiny" type="button" data-action="auth-sync-now">${icon('refresh')} Sync now</button>
          <button class="btn btn--ghost btn--tiny" type="button" data-action="auth-load-cloud">${icon('download')} Load cloud card</button>
          <button class="btn btn--ghost btn--tiny" type="button" data-action="auth-signout">Sign out</button>
        </div>
      </div>`;
  };

  const render = () => {
    const p = GL.store.state.profile;
    const c = GL.store.profileCompleteness();
    return `
    <div class="view view--medical">
      <div class="page-heading">
        <div>
          <p class="eyebrow"><span class="dot dot--gold"></span> Prepare · your card</p>
          <h1>Two minutes now.<br>Spoken for later.</h1>
          <p>A crash can take away your voice. This card gives it back to you — blood group, allergies, medicines and the two people who should be called.</p>
        </div>
        <div class="page-heading__meta">
          <span class="save-state" data-save-state>${saveState()}</span>
          <span class="mono demo-date">${backendStatus() && backendStatus().mode === 'supabase'
            ? (backendStatus().userEmail ? 'SUPABASE SYNC · CONSENT-GATED' : 'SUPABASE · SIGN IN TO SYNC CARD')
            : 'LOCAL DEMO · NOT UPLOADED'}</span>
        </div>
      </div>

      <div class="medical-grid">
        <div class="medical-form-wrap">
          <div class="card form-card">
            <div class="form-card__head">
              <div>
                <p class="eyebrow">The card that speaks for you</p>
                <h2>Your emergency profile</h2>
              </div>
              <span class="tag ${c.pct === 100 ? 'tag--green' : 'tag--amber'}">${c.pct}% complete</span>
            </div>

            <section class="form-section">
              <div class="form-section__title"><span>01</span><div><h3>Identity</h3><p>Who is this card for?</p></div></div>
              <div class="field-grid field-grid--2">
                <label class="field field--wide"><span>Full name</span><input type="text" data-bind="profile.name" value="${esc(p.name)}" placeholder="Your full name" autocomplete="name"></label>
                <label class="field"><span>Age</span><input type="number" min="0" max="120" data-bind="profile.age" value="${esc(p.age)}" placeholder="e.g. 22"></label>
                <label class="field"><span>Sex</span>
                  <select data-bind="profile.sex">
                    ${['Female', 'Male', 'Non-binary', 'Prefer not to say'].map((v) => `<option ${v === p.sex ? 'selected' : ''}>${v}</option>`).join('')}
                  </select>
                </label>
                <label class="field"><span>Blood group</span>
                  <select class="blood-select" data-bind="profile.bloodGroup">
                    ${D.bloodGroups.map((g) => `<option value="${esc(g)}" ${g === p.bloodGroup ? 'selected' : ''}>${esc(g)}</option>`).join('')}
                  </select>
                </label>
                <label class="field"><span>Phone <small>optional</small></span><input type="tel" data-bind="profile.phone" value="${esc(p.phone)}" placeholder="+91" autocomplete="tel"></label>
              </div>
            </section>

            <section class="form-section">
              <div class="form-section__title"><span>02</span><div><h3>Medical alerts</h3><p>What must a responder know before touching you?</p></div></div>
              <div class="field-grid field-grid--2">
                <label class="field"><span>Allergies</span><input type="text" data-bind="profile.allergies" value="${esc(p.allergies)}" placeholder="e.g. Penicillin"></label>
                <label class="field"><span>Medicines</span><input type="text" data-bind="profile.medications" value="${esc(p.medications)}" placeholder="e.g. Blood thinners"></label>
                <label class="field"><span>Conditions</span><input type="text" data-bind="profile.conditions" value="${esc(p.conditions)}" placeholder="Diabetes, asthma, heart stent"></label>
                <label class="field"><span>Organ donor <small>optional</small></span>
                  <span class="inline-select">
                    <select data-bind="profile.organDonor" data-type="boolean">
                      <option value="true" ${p.organDonor ? 'selected' : ''}>Registered / yes</option>
                      <option value="false" ${!p.organDonor ? 'selected' : ''}>No or not sure</option>
                    </select>
                  </span>
                </label>
                <label class="field field--wide"><span>For responders <small>optional</small></span><textarea rows="2" data-bind="profile.notes" placeholder="Language, mobility, a note that helps a stranger help you.">${esc(p.notes)}</textarea></label>
              </div>
            </section>

            <section class="form-section">
              <div class="form-section__title"><span>03</span><div><h3>Emergency contacts</h3><p>People a hospital should call — not necessarily the first person in your phone.</p></div></div>
              <div class="contact-list">
                ${p.contacts.map((contact, i) => contactHTML(contact, i)).join('')}
              </div>
              <button class="add-person add-person--dashed" type="button" data-action="medical-add-contact">${icon('plus')} Add another contact</button>
            </section>

            <section class="form-section">
              <div class="form-section__title"><span>04</span><div><h3>Consent & sharing</h3><p>You stay in control of your own card.</p></div></div>
              <label class="switch-row">
                <span class="switch"><input type="checkbox" data-bind="profile.consent" ${p.consent ? 'checked' : ''}><i></i></span>
                <span class="switch-row__copy"><b>Share during a crash alert</b><small>The receiving trauma hospital can open this card when a crash alert is accepted.</small></span>
              </label>
              <label class="switch-row">
                <span class="switch"><input type="checkbox" data-bind="profile.shareBystander" ${p.shareBystander ? 'checked' : ''}><i></i></span>
                <span class="switch-row__copy"><b>Show critical details to a bystander</b><small>Only blood group, allergies and emergency contacts. Never your full history.</small></span>
              </label>
              <div class="consent-note">${icon('shield')} ${backendStatus() && backendStatus().mode === 'supabase'
                ? 'Your card stores locally first, then syncs to Supabase only when you are signed in and consent stays on. Owner-only RLS, revocable any time. Never demo with real patient data.'
                : 'This demo stores everything in your browser. Nothing is uploaded. A real deployment would need encryption, audit logs and the right to revoke.'}</div>
              ${syncCardHTML()}
            </section>

            <div class="form-card__foot">
              <span class="save-state" data-save-state>${saveState()}</span>
              <button class="btn btn--ghost btn--tiny" type="button" data-action="medical-reset">${icon('refresh')} Reset sample card</button>
            </div>
          </div>

          <section class="card medical-help">
            <div class="section-head section-head--compact">
              <div><p class="eyebrow">After the crash</p><h2>What the hospital sees.</h2></div>
              ${icon('eye')}
            </div>
            <div class="help-steps">
              <div><span>${icon('broadcast')}</span><b>A crash is detected</b><p>Sensor, tag scan or bystander report. Your card is pulled only with consent.</p></div>
              <div><span>${icon('hospital')}</span><b>A hospital accepts</b><p>The trauma team opens blood group, allergies, medicines and contacts.</p></div>
              <div><span>${icon('ambulance')}</span><b>Care starts earlier</b><p>The right blood and the right specialist can be ready at the door.</p></div>
            </div>
          </section>
        </div>

        <aside class="medical-side">
          <div class="side-sticky">
            <div id="medical-preview">${idCardHTML()}</div>
            <div class="card id-actions">
              <button class="btn btn--primary btn--block" type="button" data-action="medical-test">${icon('play')} Scan this card in the sandbox</button>
              <div class="id-actions__row">
                <button class="btn btn--ghost" type="button" data-action="medical-print">${icon('printer')} Print card</button>
                <button class="btn btn--ghost" type="button" data-action="medical-download-qr">${icon('download')} QR</button>
              </div>
              <p class="id-actions__note">${icon('info')} The QR carries an opaque card ID only. Scanning it is a demo, not a real lookup.</p>
            </div>
            ${completenessHTML()}
            <div class="card privacy-card">
              <div class="privacy-card__head">${icon('lock')}<b>Privacy, in plain words</b></div>
              <ul class="check-list check-list--small">
                <li>${icon('check')} ${backendStatus() && backendStatus().mode === 'supabase'
                  ? 'Local first. Cloud copy only when signed in + consent on.'
                  : 'Stored locally. No server, no upload.'}</li>
                <li>${icon('check')} Shared only with an accepting hospital.</li>
                <li>${icon('check')} Bystanders see critical details only.</li>
                <li>${icon('check')} Revocable consent, not fine print.</li>
              </ul>
              <button class="btn btn--danger btn--tiny btn--block" type="button" data-action="data-delete-all">${icon('trash')} Delete all app data</button>
            </div>
          </div>
        </aside>
      </div>
    </div>`;
  };

  const refreshQR = () => {
    const p = GL.store.state.profile;
    const url = U.qrDataUrl(qrPayload(p), 4);
    const img = document.querySelector('[data-medical-qr]');
    if (!img) return;
    if (url) {
      img.src = url;
      img.style.visibility = 'visible';
    } else {
      img.style.visibility = 'hidden';
    }
  };

  const syncPreview = () => {
    const host = document.getElementById('medical-preview');
    if (host) {
      host.innerHTML = idCardHTML();
      refreshQR();
    }
    const comp = document.getElementById('medical-completeness');
    if (comp) comp.outerHTML = completenessHTML();
    const tag = document.querySelector('.form-card__head .tag');
    if (tag) {
      const c = GL.store.profileCompleteness();
      tag.textContent = c.pct + '% complete';
      tag.className = 'tag ' + (c.pct === 100 ? 'tag--green' : 'tag--amber');
    }
  };

  const confirmReset = () => {
    GL.modal.open(`
      <div class="modal-hero modal-hero--amber">
        <span class="modal-hero__icon">${icon('refresh')}</span>
        <div>
          <p class="eyebrow">Reset medical card</p>
          <h2 id="modal-title">Go back to the sample card?</h2>
          <p>Your edits in this browser will be replaced by the demo profile (Ravi Kumar, B+). This cannot be undone.</p>
        </div>
      </div>
      <div class="modal-body">
        <div class="modal-actions">
          <button class="btn btn--ghost" type="button" data-close-modal>Keep my card</button>
          <button class="btn btn--danger" type="button" data-action="medical-reset-confirm">${icon('refresh')} Reset card</button>
        </div>
      </div>`, { label: 'Reset medical card', className: 'modal--medium' });
  };

  const downloadQR = () => {
    try {
      if (typeof window.qrcode !== 'function') throw new Error('qr unavailable');
      const qr = window.qrcode(0, 'M');
      qr.addData(qrPayload(GL.store.state.profile));
      qr.make();
      const svg = qr.createSvgTag({ cellSize: 7, margin: 28, scalable: true, alt: 'Setu demo medical card QR', title: 'Setu demo medical card' });
      U.downloadFile('goldenlink-medical-qr.svg', svg, 'image/svg+xml;charset=utf-8');
      GL.toast('QR downloaded as SVG.', { type: 'success' });
    } catch (e) {
      GL.toast('The QR code could not be generated in this browser.', { type: 'error' });
    }
  };

  const testCard = () => {
    if (GL.store.isBusy()) {
      GL.toast('Finish or reset the current run first.', { type: 'warning' });
      return;
    }
    if (!GL.store.useProfilePassenger()) return;
    GL.navigate('demo');
    GL.store.start('profile', {
      label: 'Setu card scanned',
      firstLog: 'Setu tag scanned by a bystander. 20-second cancel window started.',
      extraLog: 'Card pulled with consent · blood group and allergies attached.'
    });
    GL.render();
    GL.toast('Your card is in the sandbox. Cancel window is live.', { type: 'info', duration: 3000 });
  };

  const confirmDeleteAll = () => {
    GL.modal.open(`
      <div class="modal-hero modal-hero--red">
        <span class="modal-hero__icon">${icon('trash')}</span>
        <div><p class="eyebrow">Data &amp; privacy</p><h2>Delete everything?</h2><p>Medical card, drill log, cost settings, cached app files and queued writes on this device. This cannot be undone.</p></div>
      </div>
      <div class="modal-body">
        <div class="modal-actions">
          <button class="btn btn--ghost" type="button" data-close-modal>Keep my data</button>
          <button class="btn btn--danger" type="button" data-action="data-delete-all-confirm">${icon('trash')} Delete all</button>
        </div>
      </div>`, { label: 'Delete all app data', className: 'modal--medium' });
  };

  Object.assign(GL.actions, {
    'data-delete-all': () => confirmDeleteAll(),
    'data-delete-all-confirm': async () => {
      GL.modal.close();
      try { localStorage.clear(); } catch (e) {}
      try { sessionStorage.clear(); } catch (e) {}
      try {
        if (navigator.serviceWorker) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
        }
      } catch (e) {}
      try {
        if (window.caches) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
      } catch (e) {}
      location.reload();
    },
    'medical-add-contact': () => {
      if (GL.store.addContact()) {
        GL.store.saveProfile();
        const cards = document.querySelectorAll('.contact-card');
        const fields = cards.length ? cards[cards.length - 1].querySelectorAll('input') : [];
        if (fields.length) fields[0].focus();
      }
    },
    'medical-remove-contact': (data) => {
      GL.store.removeContact(data.id);
    },
    'medical-print': () => {
      window.print();
    },
    'medical-download-qr': () => downloadQR(),
    'medical-test': () => testCard(),
    'medical-reset': () => confirmReset(),
    'medical-reset-confirm': () => {
      GL.store.resetProfile();
      GL.modal.close();
      GL.render();
    },
    'auth-signin': async (data, btn) => {
      const email = (document.getElementById('gl-auth-email') || {}).value || '';
      const password = (document.getElementById('gl-auth-password') || {}).value || '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        GL.toast('Enter a valid email address first.', { type: 'warning' });
        return;
      }
      if (password.length < 6) {
        GL.toast('Password must be at least 6 characters.', { type: 'warning' });
        return;
      }
      if (btn) { btn.disabled = true; btn.textContent = 'Signing in…'; }
      try {
        await GL.backend.signIn(email.trim(), password);
        const loaded = await GL.backend.fetchMyProfile();
        if (loaded && loaded.found) {
          GL.toast('Signed in. Your cloud card was loaded into this browser.', { type: 'success' });
          GL.ui.updateAvatar();
        } else {
          const synced = await GL.backend.syncProfileNow();
          GL.toast(synced && synced.ok
            ? 'Signed in. This card was synced to your Supabase account.'
            : 'Signed in. Use “Sync now” when consent is on to upload the card.', { type: 'success' });
        }
        GL.render();
      } catch (err) {
        if (btn) { btn.disabled = false; }
        GL.toast(String(err && err.message || 'Sign-in failed.'), { type: 'error' });
        GL.render();
      }
    },
    'auth-signup': async (data, btn) => {
      const email = (document.getElementById('gl-auth-email') || {}).value || '';
      const password = (document.getElementById('gl-auth-password') || {}).value || '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        GL.toast('Enter a valid email address first.', { type: 'warning' });
        return;
      }
      if (password.length < 6) {
        GL.toast('Password must be at least 6 characters (Supabase default).', { type: 'warning' });
        return;
      }
      if (btn) { btn.disabled = true; btn.textContent = 'Creating…'; }
      try {
        await GL.backend.signUp(email.trim(), password);
        const synced = await GL.backend.syncProfileNow();
        GL.toast(synced && synced.ok
          ? 'Account created and card synced under owner-only RLS.'
          : 'Account created. Turn consent on and press “Sync now”.', { type: 'success' });
        GL.render();
      } catch (err) {
        if (btn) { btn.disabled = false; }
        GL.toast(String(err && err.message || 'Sign-up failed.'), { type: 'error' });
        GL.render();
      }
    },
    'auth-signout': async () => {
      await GL.backend.signOut();
      GL.toast(GL.backend && GL.backend.mode === 'supabase'
        ? 'Signed out. The card stays in this browser; drill data goes to the shared demo database.'
        : 'Signed out. The card stays in this browser only.', { type: 'info' });
      GL.render();
    },
    'auth-sync-now': async (data, btn) => {
      if (!GL.store.state.profile.consent) {
        GL.toast('Turn on “Share during a crash alert” consent first — no consent, no sync.', { type: 'warning' });
        return;
      }
      if (btn) { btn.disabled = true; btn.textContent = 'Syncing…'; }
      const result = await GL.backend.syncProfileNow();
      if (result && result.ok) {
        GL.toast('Medical card synced to Supabase (owner-only).', { type: 'success' });
      } else if (result && result.skipped === 'queued') {
        GL.toast('Offline — sync queued and will retry automatically.', { type: 'warning' });
      } else {
        GL.toast('Nothing synced: ' + ((result && result.skipped) || 'unknown reason') + '.', { type: 'warning' });
      }
      GL.render();
    },
    'auth-load-cloud': async (data, btn) => {
      if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
      const result = await GL.backend.fetchMyProfile();
      if (result && result.found) {
        GL.toast('Cloud card loaded into this browser.', { type: 'success' });
        GL.ui.updateAvatar();
      } else {
        GL.toast('No cloud card found for this account yet. Press “Sync now” first.', { type: 'info' });
      }
      GL.render();
    }
  });

  GL.views = GL.views || {};
  GL.views.medical = {
    render,
    mounted() {
      refreshQR();
    },
    syncPreview
  };
})(window.GL = window.GL || {});
