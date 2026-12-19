/* Setu - cinematic opening intro.
   Draws the bridge symbol, sends a pulse from the crash shore to the care
   shore, then dissolves. Shown once per session; skippable; respects
   reduced motion. No dependencies. */
(function () {
  'use strict';
  const KEY = 'gl.intro.v2';
  const root = document.getElementById('intro');
  if (!root) return;

  const enter = document.getElementById('intro-enter');
  const stage = root.querySelector('.intro__stage');
  const arc = root.querySelector('.intro-arc');
  const pulse = root.querySelector('.intro-pulse');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let closed = false;

  try {
    if (sessionStorage.getItem(KEY) === '1') { root.remove(); return; }
  } catch (e) {}

  document.body.classList.add('intro-open');

  const close = () => {
    if (closed) return;
    closed = true;
    try { sessionStorage.setItem(KEY, '1'); } catch (e) {}
    document.body.classList.remove('intro-open');
    root.classList.add('is-leaving');
    const finish = () => {
      root.hidden = true;
      if (root.parentNode) root.parentNode.removeChild(root);
      const main = document.getElementById('view');
      if (main) main.focus({ preventScroll: true });
    };
    if (reduce) finish();
    else window.setTimeout(finish, 450);
  };

  if (enter) {
    enter.focus({ preventScroll: true });
    enter.addEventListener('click', close);
  }
  document.addEventListener('keydown', (event) => {
    if (closed) return;
    if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      close();
    }
  });

  /* A pulse of light travels from one shore to the other.
     Precompute points once and move the pulse with a transform: calling
     getPointAtLength and rewriting cx/cy every frame forces SVG geometry
     work on each frame (measured ~3 ms/frame in Lighthouse). */
  if (pulse && arc && !reduce) {
    const length = arc.getTotalLength();
    const SAMPLES = 240;
    const points = [];
    for (let i = 0; i < SAMPLES; i++) points.push(arc.getPointAtLength((i / SAMPLES) * length));
    const baseX = Number(pulse.getAttribute('cx')) || 0;
    const baseY = Number(pulse.getAttribute('cy')) || 0;
    let started = null;
    let rafId = null;
    const step = (now) => {
      if (closed) { rafId = null; return; }
      if (!started) started = now;
      const phase = ((now - started) % 2800) / 2800;
      const point = points[Math.min(SAMPLES - 1, Math.floor(phase * SAMPLES))];
      pulse.style.transform = `translate(${(point.x - baseX).toFixed(1)}px, ${(point.y - baseY).toFixed(1)}px)`;
      pulse.style.opacity = phase < 0.04 || phase > 0.96 ? '0' : '1';
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (rafId) window.cancelAnimationFrame(rafId);
        rafId = null;
      } else if (!rafId && !closed) {
        rafId = window.requestAnimationFrame(step);
      }
    });
  }

  /* Pointer parallax gives the symbol a little depth. */
  if (stage && !reduce) {
    root.addEventListener('pointermove', (event) => {
      const rect = root.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      stage.style.transform = `rotateX(${(-y * 7).toFixed(2)}deg) rotateY(${(x * 9).toFixed(2)}deg)`;
    });
    root.addEventListener('pointerleave', () => { stage.style.transform = ''; });
  }

  if (reduce) {
    window.setTimeout(close, 700);
  } else {
    // After the progress line finishes (2.1s), give the wordmark one beat.
    window.setTimeout(close, 2200);
  }
})();
