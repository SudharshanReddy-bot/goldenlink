/* Applies the saved theme before first paint.
   Kept as a file (not inline) so index.html can ship a strict
   Content-Security-Policy without 'unsafe-inline' for scripts.
   Also applies the non-critical stylesheets (view CSS, web fonts) that
   index.html loads non-blocking with media="print" once the DOM is parsed. */
(function () {
  'use strict';
  try {
    var saved = JSON.parse(localStorage.getItem('gl.theme.v1'));
    if (saved === 'light' || saved === 'dark') {
      document.documentElement.dataset.theme = saved;
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', saved === 'dark' ? '#060b11' : '#f8fafc');
    }
  } catch (e) {}

  document.addEventListener('DOMContentLoaded', function () {
    var links = document.querySelectorAll('link[data-async-css]');
    for (var i = 0; i < links.length; i++) links[i].media = 'all';
  });
})();
