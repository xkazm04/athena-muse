// What every page of every direction has in common: which light and which mark are being tried, and the way to the other pages.
// SITE.on(fn) is called now and whenever the light changes: fn({ light, mark }).
(function () {
  'use strict';
  const root = document.documentElement, body = document.body, own = body.dataset.light || 'night', hear = [], now = { light: own, mark: 'theta' }, framed = parent !== window;
  const MARK = {
    theta: '<svg viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="50" rx="32.8" ry="38" stroke-width="10.5"/><path class="h" d="M4 50h92" stroke-width="5.6"/></svg>',
    ring: '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="h" cx="50" cy="50" r="42" stroke-width="5"/><circle class="h" cx="50" cy="50" r="25" stroke-width="5" opacity=".7"/><circle cx="50" cy="50" r="9" fill="currentColor" stroke="none"/></svg>'
  };
  function show() { root.dataset.light = now.light; root.dataset.mark = now.mark; for (const m of document.querySelectorAll('.mark')) m.innerHTML = MARK[now.mark]; for (const f of hear) f(now); }
  window.SITE = {
    get light() { return now.light; }, own, on(f) { hear.push(f); f(now); }, /** A page may move its own light (as direction B does). */ set(l) { if (l !== now.light) { now.light = l; show(); } }, marks: show
  };
  addEventListener('message', e => { const d = e.data; if (!d || d.to !== 'athena-site') return; now.light = d.light || own; if (MARK[d.mark]) now.mark = d.mark; SITE.held = !!d.light; show(); });
  addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href]'), h = a && a.getAttribute('href'); if (!framed || !h || !/^[a-z]+\.html(#.*)?$/.test(h)) return; e.preventDefault(); parent.postMessage({ from: 'athena-site', go: h }, '*'); });
  show(); if (framed) parent.postMessage({ from: 'athena-site', ready: 1 }, '*');
})();
