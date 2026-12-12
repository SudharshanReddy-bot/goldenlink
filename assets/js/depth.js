/* Setu - cinematic depth.
   Pointer parallax on [data-depth] and 3D tilt on [data-tilt], with a
   MutationObserver so it keeps working across view re-renders.
   CSS only, no dependencies; disabled for reduced motion and touch. */
(function () {
  'use strict';

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia('(pointer: fine)').matches;
  if (reduce || !fine) return;

  let pointerX = window.innerWidth / 2;
  let pointerY = window.innerHeight / 2;
  let frame = 0;

  const applyDepth = () => {
    frame = 0;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const nx = (pointerX - cx) / cx;
    const ny = (pointerY - cy) / cy;
    document.querySelectorAll('[data-depth]').forEach((el) => {
      const amount = Number(el.dataset.depth) || 6;
      el.style.transform = `translate3d(${(nx * amount).toFixed(2)}px, ${(ny * amount).toFixed(2)}px, 0)`;
    });
  };

  window.addEventListener('pointermove', (event) => {
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (!frame) frame = window.requestAnimationFrame(applyDepth);
  }, { passive: true });

  window.addEventListener('pointerleave', () => {
    pointerX = window.innerWidth / 2;
    pointerY = window.innerHeight / 2;
    if (!frame) frame = window.requestAnimationFrame(applyDepth);
  }, { passive: true });

  const bindTilt = (el) => {
    if (el.dataset.tiltBound === '1') return;
    el.dataset.tiltBound = '1';
    const strength = Number(el.dataset.tilt) || 5;
    el.addEventListener('pointermove', (event) => {
      const rect = el.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      el.classList.add('is-tilting');
      el.style.transform =
        `perspective(1100px) rotateX(${(-y * strength).toFixed(2)}deg) rotateY(${(x * strength).toFixed(2)}deg)`;
    }, { passive: true });
    el.addEventListener('pointerleave', () => {
      el.classList.remove('is-tilting');
      el.style.transform = '';
    }, { passive: true });
  };

  const scan = () => {
    document.querySelectorAll('[data-tilt]').forEach(bindTilt);
  };

  scan();
  let queued = 0;
  const scheduleScan = () => {
    if (queued) return;
    queued = window.requestAnimationFrame(() => { queued = 0; scan(); });
  };
  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.body, { childList: true, subtree: true });
})();
