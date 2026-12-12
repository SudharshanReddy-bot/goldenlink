/* Option 3 - Haptic cues.
   Vibration patterns on crash, accept, pass and cancel. Silent when the
   device or browser does not support vibration (iOS Safari, desktops).

     <script src="labs/haptics.js"></script> */
(function (GL) {
  'use strict';
  if (!GL || !GL.store) return;

  const supported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
  const PATTERNS = {
    crash: [140, 70, 140, 70, 260],
    accepted: [90],
    passed: [45, 45, 45],
    cancelled: [40],
    arrived: [60, 40, 60]
  };

  const buzz = (kind) => {
    if (!supported) return false;
    try { return navigator.vibrate(PATTERNS[kind] || 60); } catch (e) { return false; }
  };

  GL.haptics = { supported, buzz, patterns: PATTERNS };
  if (!supported) return;

  const wrap = (name, after) => {
    const original = GL.store[name];
    if (typeof original !== 'function') return;
    GL.store[name] = function () {
      const result = original.apply(this, arguments);
      try { after(result); } catch (e) {}
      return result;
    };
  };

  wrap('start', () => buzz('crash'));
  wrap('accept', () => buzz('accepted'));
  wrap('pass', () => buzz('passed'));
  wrap('cancel', () => buzz('cancelled'));
  wrap('arrive', () => buzz('arrived'));
})(window.GL = window.GL || {});
