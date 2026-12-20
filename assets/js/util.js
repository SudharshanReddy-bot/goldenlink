/* Setu — shared utilities */
(function (GL) {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  const icon = (name, cls = '') =>
    `<svg class="ic ${cls}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;

  const fmtNumber = (n, decimals = 0) => {
    if (!Number.isFinite(Number(n))) return '—';
    return new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    }).format(Number(n));
  };

  const fmtMoney = (n) => '₹' + fmtNumber(Math.round(n));

  const fmtSecs = (n) => {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    const s = Math.max(0, Number(n));
    return s < 10 ? s.toFixed(1) + 's' : Math.round(s) + 's';
  };

  const fmtDuration = (secs) => {
    if (secs == null || !Number.isFinite(Number(secs))) return '—';
    const s = Math.round(Number(secs));
    if (s < 60) return s + 's';
    return Math.floor(s / 60) + 'm ' + String(s % 60).padStart(2, '0') + 's';
  };

  const fmtDate = (ts) => {
    try {
      return new Intl.DateTimeFormat('en-IN', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
      }).format(new Date(ts));
    } catch (e) { return '—'; }
  };

  const fmtClock = (date = new Date()) => {
    try {
      return new Intl.DateTimeFormat('en-IN', {
        hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata'
      }).format(date);
    } catch (e) {
      return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    }
  };

  const relative = (ts) => {
    if (!ts) return '—';
    const diff = Math.max(0, Date.now() - ts);
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + 'm ago';
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + 'h ago';
    const days = Math.floor(hrs / 24);
    return days + 'd ago';
  };

  const getPath = (obj, path) => String(path).split('.').reduce((acc, key) => {
    if (acc == null) return undefined;
    return acc[key];
  }, obj);

  const setPath = (obj, path, value) => {
    const keys = String(path).split('.');
    let cursor = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      const key = keys[i];
      if (!cursor[key] || typeof cursor[key] !== 'object') cursor[key] = {};
      cursor = cursor[key];
    }
    cursor[keys[keys.length - 1]] = value;
    return obj;
  };

  const debounce = (fn, delay = 250) => {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  };

  const uid = (prefix = 'gl') =>
    prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const initials = (name) => {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'GL';
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  };

  const firstName = (name) =>
    String(name || '').trim().split(/\s+/)[0].replace(/[,;:·–—-]+$/, '') || 'there';

  const parseAge = (text) => {
    const match = String(text || '').match(/\b(\d{1,2})\b/);
    return match ? Number(match[1]) : null;
  };

  const storage = {
    get(key, fallback = null) {
      try {
        const raw = localStorage.getItem(key);
        return raw == null ? fallback : JSON.parse(raw);
      } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; }
      catch (e) { return false; }
    },
    remove(key) {
      try { localStorage.removeItem(key); } catch (e) {}
    }
  };

  const qrDataUrl = (text, cellSize = 4) => {
    try {
      if (typeof window.qrcode !== 'function') return null;
      const qr = window.qrcode(0, 'M');
      qr.addData(String(text));
      qr.make();
      return qr.createDataURL(cellSize, cellSize * 2);
    } catch (e) {
      return null;
    }
  };

  /* Android/iOS WebView shells ignore blob downloads, so in the native
     app a text export is copied to the clipboard instead of "downloaded". */
  const nativeShell = () =>
    typeof window !== 'undefined' &&
    !!(window.Capacitor || window.androidBridge ||
       (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.bridge));

  const copyText = (text) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) return true;
    } catch (e) {}
    try {
      if (navigator.clipboard) { navigator.clipboard.writeText(text); return true; }
    } catch (e) {}
    return false;
  };

  const downloadFile = (filename, content, type = 'text/plain;charset=utf-8') => {
    if (typeof content === 'string' && nativeShell()) {
      const ok = copyText(content);
      if (GL.toast) {
        GL.toast(ok
          ? 'Copied to the clipboard - paste it into notes or a message.'
          : 'Could not copy. Open the same page on the laptop to download it.', { type: ok ? 'success' : 'error' });
      }
      return ok;
    }
    try {
      const blob = content instanceof Blob ? content : new Blob([content], { type });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      return true;
    } catch (e) {
      GL.toast('Your browser blocked the download.', { type: 'error' });
      return false;
    }
  };

  /* ---- Toasts ------------------------------------------------------- */
  const TOAST_ICONS = {
    success: 'check-circle',
    error: 'alert',
    warning: 'alert',
    info: 'info',
    emergency: 'siren'
  };

  GL.toast = (message, options = {}) => {
    const type = options.type || 'info';
    const root = document.getElementById('toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast toast--${type}`;
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.innerHTML = `
      <span class="toast__icon">${icon(TOAST_ICONS[type] || 'info')}</span>
      <div class="toast__body">
        ${options.title ? `<b>${esc(options.title)}</b>` : ''}
        <span>${esc(message)}</span>
      </div>
      <button class="toast__close" type="button" aria-label="Dismiss notification">
        ${icon('x')}
      </button>`;
    root.appendChild(el);
    const remove = () => {
      if (!el.isConnected) return;
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 220);
    };
    el.querySelector('.toast__close').addEventListener('click', remove);
    requestAnimationFrame(() => el.classList.add('is-in'));
    const duration = options.duration == null ? 4200 : options.duration;
    if (duration > 0) setTimeout(remove, duration);
  };

  /* ---- Modal ------------------------------------------------------- */
  let lastFocused = null;

  const trapFocus = (event) => {
    const layer = $('.modal-layer');
    if (!layer) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      GL.modal.close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = $$('a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])', layer)
      .filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  GL.modal = {
    open(html, options = {}) {
      const root = document.getElementById('modal-root');
      if (!root) return;
      lastFocused = document.activeElement;
      root.innerHTML = `
        <div class="modal-layer is-open" role="dialog" aria-modal="true" aria-label="${esc(options.label || 'Dialog')}">
          <div class="modal-backdrop" data-close-modal></div>
          <div class="modal ${options.className || ''}" role="document">
            <button class="modal__close" type="button" data-close-modal aria-label="Close dialog">${icon('x')}</button>
            <div class="modal__content" data-modal-content>${html}</div>
          </div>
        </div>`;
      document.documentElement.classList.add('modal-open');
      document.addEventListener('keydown', trapFocus);
      const focusTarget = $('.modal input:not([type=hidden]), .modal select, .modal textarea, .modal button:not(.modal__close)', root)
        || $('.modal__close', root);
      if (focusTarget) setTimeout(() => focusTarget.focus(), 40);
      if (typeof options.onOpen === 'function') options.onOpen(root);
    },
    set(html) {
      const content = $('[data-modal-content]');
      if (!content) return;
      content.innerHTML = html;
      const root = $('.modal-layer');
      const next = root && ($('.modal input:not([type=hidden]):not([type=checkbox]), .modal select', root) || $('.modal button:not(.modal__close)', root));
      if (next) setTimeout(() => { try { next.focus({ preventScroll: true }); } catch (e) {} }, 30);
    },
    close() {
      const root = document.getElementById('modal-root');
      if (root) root.innerHTML = '';
      document.documentElement.classList.remove('modal-open');
      document.removeEventListener('keydown', trapFocus);
      if (lastFocused && lastFocused.isConnected) {
        try { lastFocused.focus(); } catch (e) {}
      }
    },
    isOpen() {
      return !!$('.modal-layer');
    }
  };

  /* ---- Count up / reveal ------------------------------------------- */
  let io = null;
  const observed = new WeakSet();

  const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const animateCounter = (el) => {
    const target = Number(el.dataset.count || 0);
    const decimals = Number(el.dataset.decimals || 0);
    const prefix = el.dataset.prefix || '';
    const suffix = el.dataset.suffix || '';
    if (prefersReducedMotion()) {
      el.textContent = prefix + fmtNumber(target, decimals) + suffix;
      return;
    }
    const start = performance.now();
    const duration = Number(el.dataset.duration || 1100);
    const tick = (now) => {
      const p = clamp((now - start) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = prefix + fmtNumber(target * eased, decimals) + suffix;
      if (p < 1) requestAnimationFrame(tick);
      else el.textContent = prefix + fmtNumber(target, decimals) + suffix;
    };
    requestAnimationFrame(tick);
  };

  GL.observe = (root = document) => {
    if (!io) {
      io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          if (el.hasAttribute('data-count') && !el.dataset.countDone) {
            el.dataset.countDone = '1';
            animateCounter(el);
          }
          if (el.classList.contains('reveal')) el.classList.add('is-in');
          io.unobserve(el);
        });
      }, { threshold: 0.16, rootMargin: '0px 0px -30px 0px' });
    }
    $$('[data-count], .reveal', root).forEach((el) => {
      if (observed.has(el)) return;
      observed.add(el);
      if (prefersReducedMotion()) {
        el.classList.add('is-in');
        if (el.hasAttribute('data-count') && !el.dataset.countDone) {
          el.dataset.countDone = '1';
          const target = Number(el.dataset.count || 0);
          el.textContent = (el.dataset.prefix || '') + fmtNumber(target, Number(el.dataset.decimals || 0)) + (el.dataset.suffix || '');
        }
        return;
      }
      io.observe(el);
    });
  };

  /* ---- Theme ------------------------------------------------------- */
  GL.theme = {
    init() {
      const saved = storage.get('gl.theme.v1', null);
      const theme = saved === 'light' || saved === 'dark' ? saved : 'dark';
      this.apply(theme, false);
    },
    apply(theme, notify = true) {
      document.documentElement.dataset.theme = theme;
      storage.set('gl.theme.v1', theme);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', theme === 'dark' ? '#060b11' : '#f8fafc');
      $$('[data-theme-toggle]').forEach((btn) => {
        btn.innerHTML = icon(theme === 'dark' ? 'sun' : 'moon');
        btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
        btn.setAttribute('title', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
      });
      if (notify) GL.toast(theme === 'dark' ? 'Dark mode on' : 'Light mode on', { duration: 1600 });
    },
    toggle() {
      this.apply(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    }
  };

  /* Where drill data goes, for UI copy. Lazy on purpose: backend.js may load
     after util.js, and the test pages load util without a backend at all. */
  const drillsShared = () => Boolean(GL.backend && GL.backend.mode === 'supabase');
  const drillHandling = (localText) => drillsShared()
    ? 'Drill data, including location and names, goes to a shared demo database.'
    : localText;

  GL.util = {
    $, $$, esc, clamp, icon, fmtNumber, fmtMoney, fmtSecs, fmtDuration, fmtDate, fmtClock,
    relative, getPath, setPath, debounce, uid, initials, firstName, parseAge, storage,
    qrDataUrl, downloadFile, prefersReducedMotion, drillsShared, drillHandling
  };
})(window.GL = window.GL || {});
