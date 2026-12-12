/* Applies the saved theme before first paint.
   Kept as a file (not inline) so index.html can ship a strict
   Content-Security-Policy without 'unsafe-inline' for scripts. */
(function () {
  'use strict';
  try {
    var saved = JSON.parse(localStorage.getItem('gl.theme.v1'));
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.dataset.theme = saved;
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', saved === 'dark' ? '#060b11' : '#f2efe8');
    }
  } catch (e) {}
})();
