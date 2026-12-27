// The light of the page: night, dusk or day, as in the first meeting. Runs before the page is drawn, so nothing flashes.
'use strict';
(() => {
  const LIGHTS = ['night', 'dusk', 'day'], root = document.documentElement;
  const stored = () => { try { return localStorage.getItem('athena-spec-light'); } catch { return null; } };
  const put = (l) => {
    root.dataset.light = l;
    for (const b of document.querySelectorAll('[data-lit]')) { b.lastElementChild.textContent = l; b.setAttribute('aria-label', `Light: ${l}. Change it`); }
    dispatchEvent(new CustomEvent('light', { detail: l }));
  };
  root.dataset.light = LIGHTS.includes(stored()) ? stored() : 'night';
  root.classList.add('js');
  addEventListener('DOMContentLoaded', () => {
    put(root.dataset.light);
    for (const b of document.querySelectorAll('[data-lit]')) b.onclick = () => {
      const l = LIGHTS[(LIGHTS.indexOf(root.dataset.light) + 1) % 3];
      try { localStorage.setItem('athena-spec-light', l); } catch { /* kept until the page is closed */ }
      if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(() => put(l)); else put(l);
    };
  });
})();
