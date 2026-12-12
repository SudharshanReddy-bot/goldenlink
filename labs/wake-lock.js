/* Option 4 - Wake lock.
   Keeps the screen awake while a crash run is active, and re-acquires the
   lock when the tab becomes visible again. Silent fallback when unsupported.

     <script src="labs/wake-lock.js"></script> */
(function (GL) {
  'use strict';
  if (!GL || !GL.store) return;

  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  let sentinel = null;

  const request = async () => {
    if (!supported || sentinel) return false;
    try {
      sentinel = await navigator.wakeLock.request('screen');
      sentinel.addEventListener('release', () => { sentinel = null; });
      return true;
    } catch (e) {
      sentinel = null;
      return false;
    }
  };

  const release = () => {
    if (!sentinel) return;
    try { sentinel.release(); } catch (e) {}
    sentinel = null;
  };

  GL.wakeLock = { supported, request, release, isHeld: () => !!sentinel };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !sentinel && GL.store.isBusy()) request();
  });

  const wrap = (name, after) => {
    const original = GL.store[name];
    if (typeof original !== 'function') return;
    GL.store[name] = function () {
      const result = original.apply(this, arguments);
      try { after(result); } catch (e) {}
      return result;
    };
  };

  wrap('start', request);
  wrap('accept', request);
  wrap('cancel', release);
  wrap('arrive', release);
  wrap('reset', release);
})(window.GL = window.GL || {});
