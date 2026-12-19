/* Applies the saved theme before first paint.
   Kept as a file (not inline) so index.html can ship a strict
   Content-Security-Policy without 'unsafe-inline' for scripts.
   Also manages the non-critical stylesheets that index.html loads
   non-blocking with media="print": global ones (web fonts, cinema backdrop)
   apply once the DOM is parsed, view ones apply when that view renders. */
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

  function apply(selector) {
    var links = document.querySelectorAll(selector);
    for (var i = 0; i < links.length; i++) {
      if (links[i].media !== 'all') links[i].media = 'all';
    }
  }

  /* The view -> stylesheet mapping in index.html was derived by rendering
     each view and toggling every stylesheet (see tests/css-map.html). */
  window.setu = window.setu || {};
  window.setu.applyViewCss = function (view) {
    apply('link[data-for-view~="' + view + '"]');
  };

  document.addEventListener('DOMContentLoaded', function () {
    apply('link[data-async-css]:not([data-for-view])');
    /* Safety net for states the map was not measured in (modals, dynamic
       classes): any interaction applies the rest, in the capture phase so
       the app's own handlers run after the styles are in place. */
    var all = function () {
      apply('link[data-async-css]');
      document.removeEventListener('pointerdown', all, true);
      document.removeEventListener('keydown', all, true);
    };
    document.addEventListener('pointerdown', all, true);
    document.addEventListener('keydown', all, true);
  });
})();
