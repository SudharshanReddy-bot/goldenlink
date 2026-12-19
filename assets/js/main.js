/* Setu — bootstrap, routing and delegated events */
(function (GL) {
  'use strict';
  const U = GL.util;

  /* ---- on-demand view modules ---------------------------------------
     Heavy view scripts stay in index.html as inert data blocks
     (type="text/plain" data-lazy="view"), so boot only pays for the
     overview. They load the first time the view is opened. The
     single-file build inlines them as normal scripts, so this loader
     finds no data blocks there and is a no-op. */
  const lazyTags = () => Array.from(document.querySelectorAll('script[data-lazy]'));
  const lazyViews = () => {
    const found = new Set();
    lazyTags().forEach((tag) => (tag.dataset.lazy || '').split(/\s+/).forEach((v) => { if (v) found.add(v); }));
    return found;
  };
  const knownViews = () => {
    const found = lazyViews();
    Object.keys(GL.views || {}).forEach((v) => found.add(v));
    return found;
  };
  const loadedSrc = new Set();
  const loading = new Map();
  const loadView = (view) => {
    if (GL.views[view] || !lazyViews().has(view)) return Promise.resolve();
    if (loading.has(view)) return loading.get(view);
    const tags = lazyTags().filter((tag) => (tag.dataset.lazy || '').split(/\s+/).includes(view));
    const job = tags.reduce((chain, tag) => chain.then(() => new Promise((resolve) => {
      const src = tag.getAttribute('src');
      if (!src || loadedSrc.has(src)) return resolve();
      const script = document.createElement('script');
      script.src = src;
      script.onload = script.onerror = () => { loadedSrc.add(src); resolve(); };
      document.head.appendChild(script);
    })), Promise.resolve()).then(() => { loading.delete(view); });
    loading.set(view, job);
    return job;
  };
  GL.loadView = loadView;

  const viewFromHash = () => {
    const raw = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    return knownViews().has(raw) ? raw : 'overview';
  };

  const updateSaveState = (text) => {
    document.querySelectorAll('[data-save-state]').forEach((node) => {
      node.innerHTML = text;
    });
  };

  const handleFieldUpdate = (el) => {
    const path = el.dataset.bind;
    if (!path) return;
    let value = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.type === 'boolean' || path === 'profile.organDonor') {
      value = String(value) === 'true';
    }
    U.setPath(GL.store.state, path, value);

    if (path.startsWith('profile.')) {
      if (el.type === 'checkbox') {
        // Checkbox handlers fire on input; persist right away.
        GL.store.saveProfileSoon();
      } else {
        updateSaveState('<span class="saved-dot"></span> Saving…');
        GL.store.saveProfileSoon();
      }
      if (path === 'profile.name') GL.ui.updateAvatar();
      if (GL.store.state.view === 'medical' && GL.views.medical) {
        GL.views.medical.syncPreview();
      }
    }

    if (GL.store.state.view === 'triage' && GL.views.triage) {
      GL.views.triage.sync();
    }
  };

  const onClick = (event) => {
    const closer = event.target.closest('[data-close-modal]');
    if (closer) {
      GL.modal.close();
      return;
    }
    const nav = event.target.closest('[data-view]');
    if (nav) {
      event.preventDefault();
      if (GL.modal.isOpen()) GL.modal.close();
      document.body.classList.remove('sidebar-open');
      const scrollTarget = nav.dataset.scroll;
      GL.navigate(nav.dataset.view, { scroll: !scrollTarget });
      if (scrollTarget) {
        window.setTimeout(() => {
          document.getElementById(scrollTarget)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      }
      return;
    }
    const target = event.target.closest('[data-action]');
    if (!target) return;
    if (target.disabled) return;
    const action = target.dataset.action;
    const fn = GL.actions && GL.actions[action];
    if (!fn) {
      console.warn('Setu: no action registered for', action);
      return;
    }
    event.preventDefault();
    try {
      fn(target.dataset, target, event);
    } catch (err) {
      console.error('Setu action failed:', action, err);
      GL.toast('Something went sideways in the demo. Try again.', { type: 'error' });
    }
  };

  const onInput = (event) => {
    const el = event.target;
    if (el.matches('[data-cost-vehicles]')) {
      GL.store.setCost({ vehicles: Number(el.value) });
      GL.views.impact?.syncCost();
      return;
    }
    if (el.matches('[data-cost-sensors]')) {
      GL.store.setCost({ sensors: el.checked });
      GL.views.impact?.syncCost();
      return;
    }
    if (!el.matches('[data-bind]')) return;
    handleFieldUpdate(el);
    if (el.dataset.rerender === 'true') {
      // Checkbox toggles that change layout/count should redraw once.
      window.setTimeout(() => GL.render(), 0);
    }
  };

  const onChange = (event) => {
    const el = event.target;
    if (el.matches('[data-cost-sensors]')) {
      GL.store.setCost({ sensors: el.checked });
      GL.views.impact?.syncCost();
      return;
    }
    if (!el.matches('[data-bind]')) return;
    if (el.tagName === 'SELECT') {
      handleFieldUpdate(el);
      if (el.dataset.rerender === 'true') {
        GL.render();
      }
    }
  };

  const onKeydown = (event) => {
    if (event.key === 'Escape') {
      document.body.classList.remove('sidebar-open');
    }
  };

  const init = () => {
    GL.theme.init();

    // Seed a view from the URL (deep-linkable). state.view is set once the
    // view's script (if lazy) has loaded, so no render can fall back early.
    const initialView = viewFromHash();
    if (!location.hash) {
      try { history.replaceState({ view: initialView }, '', '#' + initialView); } catch (e) {}
    }

    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('keydown', onKeydown);

    const routeTo = (next) => {
      if (next === GL.store.state.view && GL.views[next]) return;
      loadView(next).then(() => {
        const view = GL.views[next] ? next : 'overview';
        GL.store.state.view = view;
        GL.render();
      });
    };
    window.addEventListener('popstate', () => routeTo(viewFromHash()));
    window.addEventListener('hashchange', () => routeTo(viewFromHash()));

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        GL.ui.updateLive();
        // Coming back: pull other devices' incidents/drills + flush the queue.
        if (GL.backend && GL.backend.mode === 'supabase') {
          GL.backend.syncRemoteIncidents().catch(() => {});
          GL.backend.flushOutbox({ force: true }).catch(() => {});
        }
      }
    });

    // First paint: the boot screen stays until the initial view's script
    // (if it was lazy) is ready.
    loadView(initialView).then(() => {
      GL.store.state.view = GL.views[initialView] ? initialView : 'overview';
      GL.render();
      GL.ui.updateClock();
    });

    // Restore the phone crash sensor if it was enabled in a previous visit.
    // iOS still needs a tap (permission), handled by resumeIfEnabled.
    if (GL.sensor) GL.sensor.resumeIfEnabled();

    // Phase 1 backend: try the hospital table, but never block the demo.
    // Local mode resolves immediately; Supabase mode re-renders only after a
    // successful read, and only if the person is not editing a field.
    if (GL.backend) {
      GL.backend.init().then((result) => {
        if (!result || !result.changed || GL.modal.isOpen()) return;
        const active = document.activeElement;
        if (active && active.matches && active.matches('input, textarea, select')) return;
        GL.render();
      }).catch(() => {
        // refresh() reports its own failure in the data-source panel.
      });
    }

    window.addEventListener('online', () => {
      if (!GL.backend || GL.backend.mode !== 'supabase') return;
      // Back online: retry queued writes first, then refresh the directory.
      GL.backend.flushOutbox({ force: true }).catch(() => {});
      if (GL.backend.status().state === 'connected') return;
      GL.backend.refresh().then((result) => {
        if (result && result.changed && !GL.modal.isOpen()) GL.render();
      }).catch(() => {});
    });

    // Offline shell (http(s) only; file:// opens simply skip this).
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(() => {
        // A stale/broken SW must never break the demo.
      });
    }

    // Install prompt + offline banner.
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      GL.installPrompt = event;
      const btn = document.querySelector('[data-action="install-app"]');
      if (btn) btn.hidden = false;
    });
    const updateNetBanner = () => {
      const banner = document.querySelector('[data-net-banner]');
      if (banner) banner.hidden = navigator.onLine;
    };
    window.addEventListener('online', updateNetBanner);
    window.addEventListener('offline', updateNetBanner);

    // The demo clock: phases, countdowns and the ambulance.
    window.setInterval(() => {
      try {
        GL.store.tick();
        GL.ui.updateLive();
        if (GL.sensor) GL.sensor.updateHUD();
      } catch (err) {
        console.error('Setu tick failed:', err);
      }
    }, 250);

    console.info('%cSetu', 'font-weight:700;color:#f2c14e', '— sandbox ready. No real calls are made.');
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window.GL = window.GL || {});
