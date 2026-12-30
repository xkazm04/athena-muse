// Direction A, "The line": its header and footer, and the line itself. LINE.string is the stretch she stands on (it can be
// plucked, and it swings when she speaks); LINE.wire draws the rest of it down a page, as one path with rounded bends.
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg', calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const svg = (tag, set = {}, into) => { const e = document.createElementNS(NS, tag); for (const k in set) e.setAttribute(k, set[k]); if (into) into.append(e); return e; };
  /** A small element: el('p.lead', 'text') or el('ul', [children]). Text is always set as text. */
  function el(name, inside, set = {}) {
    const [tag, ...cls] = name.split('.'), e = document.createElement(tag || 'div'); if (cls.length) e.className = cls.join(' ');
    for (const k in set) k.startsWith('on') ? e.addEventListener(k.slice(2), set[k]) : e.setAttribute(k, set[k]);
    if (Array.isArray(inside)) e.append(...inside.filter(x => x != null)); else if (inside != null) e.textContent = inside; return e;
  }
  const here = (location.pathname.split('/').pop() || 'index.html').replace('.html', '') || 'index';

  // ---------- header and footer ----------
  const link = (to, name) => el('a', name, { href: to + '.html', ...(here === to ? { 'aria-current': 'page' } : {}) });
  const top = el('header.top', [
    el('a.brand', [el('span.mark'), el('span', 'Athena')], { href: 'index.html', 'aria-label': 'Athena, home' }),
    el('nav', [link('athenas', 'Athenas'), link('examples', 'Examples')], { 'aria-label': 'Pages' }),
    here === 'try' ? el('span.key') : el('a.key', 'Ask for a key', { href: 'try.html' })
  ]);
  document.body.prepend(top);
  const foot = el('footer.foot', [
    el('div.foot-in', [
      el('p', 'Athena is in development and open to invited people, on Windows 11 so far. Pictures show the real app on invented data.'),
      el('nav', [
        el('a', 'Source on GitHub', { href: 'https://github.com/xkazm04/athena-muse' }),
        el('a', 'Licence: Apache-2.0', { href: 'https://github.com/xkazm04/athena-muse/blob/main/LICENSE' }),
        el('a', 'What is kept', { href: 'try.html#kept' })
      ], { 'aria-label': 'More' })
    ])
  ]);
  document.body.append(foot);
  SITE.marks();

  // ---------- the stretch she stands on ----------
  /** string(box, { y: () => px, to: () => px }): a taut line across `box`. It is still until it is touched or she speaks. */
  function string(box, { y, to = () => box.clientWidth, open = () => false }) {
    const s = svg('svg', { class: 'string', 'aria-hidden': 'true' }, box), id = 'g' + Math.random().toString(36).slice(2, 7), g = svg('linearGradient', { id, gradientUnits: 'userSpaceOnUse' }, svg('defs', {}, s));
    const stops = [[0, 0], [.16, 1], [.84, 1], [1, 0]].map(([at, o]) => svg('stop', { offset: at, 'stop-color': 'var(--cool)', 'stop-opacity': o }, g)); // open: the wire takes over at its right end
    const glow = svg('path', { class: 'glow', stroke: `url(#${id})` }, s), core = svg('path', { class: 'core', stroke: `url(#${id})` }, s);
    let modes = [], t0 = 0, run = 0, hum = 0, W = 0, Y = 0, was = null;
    function draw(now) {
      const t = (now - t0) / 1000; let d = `M0 ${Y}`, most = 0;
      if (modes.length || hum) { const n = 72, amp = modes.map((a, i) => a * Math.cos((i + 1) * 15 * t) * Math.exp(-(1.1 + i * .55) * t));
        for (let i = 1; i <= n; i++) { const u = i / n; let v = 0; amp.forEach((a, k) => { v += a * Math.sin((k + 1) * Math.PI * u); }); if (hum) v += Math.sin(Math.PI * u) * (1.7 * Math.sin(u * 38 - now / 90) + 1.1 * Math.sin(u * 23 + now / 130)); most = Math.max(most, Math.abs(v)); d += `L${(u * W).toFixed(1)} ${(Y + v).toFixed(2)}`; } }
      else d += `H${W}`;
      core.setAttribute('d', d); glow.setAttribute('d', d);
      if (!hum && (t > 5 || most < .12)) { modes = []; const f = `M0 ${Y}H${W}`; core.setAttribute('d', f); glow.setAttribute('d', f); run = 0; return; } run = requestAnimationFrame(draw);
    }
    const wake = () => { if (!run) run = requestAnimationFrame(draw); };
    function size() { W = Math.max(1, to()); Y = y(); g.setAttribute('x2', W); stops[3].setAttribute('stop-opacity', +open()); s.setAttribute('width', box.clientWidth); s.setAttribute('height', box.clientHeight); draw(performance.now()); }
    new ResizeObserver(size).observe(box); size();
    const me = {
      size, pluck(at = .5, a = 9) { if (calm) return; const p = Math.min(.94, Math.max(.06, at)); modes = []; for (let n = 1; n <= 7; n++) modes.push(2 * a / (n * n * Math.PI * Math.PI * p * (1 - p)) * Math.sin(n * Math.PI * p)); t0 = performance.now(); wake(); },
      hum(on) { hum = on && !calm ? 1 : 0; if (hum) { t0 = performance.now(); wake(); } }
    };
    box.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const b = box.getBoundingClientRect(), now = e.clientY - b.top - Y; if (was !== null && Math.sign(was) !== Math.sign(now) && e.clientX - b.left < W) me.pluck((e.clientX - b.left) / W, Math.min(13, 4 + Math.abs(now - was) * .5) * Math.sign(now || 1)); was = now; });
    box.addEventListener('pointerleave', () => { was = null; });
    return me;
  }

  // ---------- the rest of the line ----------
  /** A way through points with rounded corners. */
  function trace(p, r) {
    let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`; const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    for (let i = 1; i < p.length - 1; i++) { const a = p[i - 1], b = p[i], c = p[i + 1], q = Math.min(r, far(a, b) / 2, far(b, c) / 2), u = q / far(a, b), v = q / far(b, c);
      d += `L${(b[0] + (a[0] - b[0]) * u).toFixed(1)} ${(b[1] + (a[1] - b[1]) * u).toFixed(1)}Q${b[0].toFixed(1)} ${b[1].toFixed(1)} ${(b[0] + (c[0] - b[0]) * v).toFixed(1)} ${(b[1] + (c[1] - b[1]) * v).toFixed(1)}`; }
    const z = p[p.length - 1]; return d + `L${z[0].toFixed(1)} ${z[1].toFixed(1)}`;
  }
  /** wire(host, plan): plan() gives ways [{ pts, r, cls }]. In every bend the line opens into its strands, as in the app's maps. */
  function wire(host, plan) {
    const s = svg('svg', { class: 'wire', 'aria-hidden': 'true' }); host.prepend(s); const heard = []; let last = '';
    function draw() {
      const ways = plan(); if (!ways) return; s.setAttribute('width', host.clientWidth); s.setAttribute('height', host.clientHeight);
      const parts = ways.flatMap(w => { const r = w.r ?? 90, c = w.cls || '', main = trace(w.pts, r); return [[main, 'glow ' + c], ...(w.strands === false ? [] : [.62, .8, 1.2, 1.42].map(f => [trace(w.pts, r * f), 'strand ' + c])), [main, 'core ' + c]]; });
      const now = JSON.stringify(parts); if (now === last) return; last = now; s.replaceChildren(...parts.map(([d, cls]) => svg('path', { d, class: cls })));
      for (const f of heard) f(s.querySelector('.core'), s);
    }
    new ResizeObserver(draw).observe(host); document.fonts.ready.then(draw); draw(); return { draw, svg: s, on(f) { heard.push(f); const c = s.querySelector('.core'); if (c) f(c, s); } };
  }
  /** The reader as a warm light on the line: it runs along to where one is reading, and stops there. */
  function reader(host, w) {
    const dot = el('i.reader', null, { 'aria-hidden': 'true' }); host.append(dot); let table = [], at = 0, run = 0;
    const goal = () => { const y = scrollY + innerHeight * .6 - (host.getBoundingClientRect().top + scrollY); let i = 0; while (i < table.length - 1 && table[i + 1][1] <= y) i++; if (scrollY + innerHeight >= document.documentElement.scrollHeight - 160) i = table.length - 1; return i; };
    const put = () => { const i = Math.floor(at), a = table[i], b = table[Math.min(i + 1, table.length - 1)], f = at - i; if (a) dot.style.transform = `translate(${a[0] + (b[0] - a[0]) * f}px,${a[1] + (b[1] - a[1]) * f}px)`; };
    const step = () => { const d = goal() - at; if (Math.abs(d) < .05) { at = goal(); put(); run = 0; return; } at += calm ? d : Math.sign(d) * Math.max(.05, Math.min(Math.abs(d), Math.abs(d) * .09)); put(); run = requestAnimationFrame(step); };
    const go = () => { if (!run && table.length) run = requestAnimationFrame(step); };
    w.on((path, s) => { const parts = [...s.querySelectorAll('.core.main')]; table = []; for (const p of parts.length ? parts : [path]) { const all = p.getTotalLength(), n = Math.ceil(all / 14); for (let i = 0; i <= n; i++) { const q = p.getPointAtLength(all * i / n); table.push([q.x, q.y]); } } at = Math.min(at, table.length - 1); put(); go(); });
    addEventListener('scroll', go, { passive: true }); return dot;
  }
  /** Something that happened runs along a path once: an answer, a signature, a word. `host` is the box the path is drawn in. */
  function pulse(host, path, { ms = 900, from = 0, to = 1, cls = '' } = {}) {
    if (calm || !path) return Promise.resolve(); const dot = el('i.reader.pulse' + cls, null, { 'aria-hidden': 'true' }), all = path.getTotalLength(), t0 = performance.now(); host.append(dot);
    return new Promise(done => { const step = now => { const u = Math.min(1, (now - t0) / ms), e = u < .5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u), q = path.getPointAtLength(all * (from + (to - from) * e)); dot.style.transform = `translate(${q.x}px,${q.y}px)`; dot.style.opacity = u > .85 ? (1 - u) / .15 : 1; if (u < 1) requestAnimationFrame(step); else { dot.remove(); done(); } }; requestAnimationFrame(step); });
  }
  /** Where an element is inside a host. */
  const inside = (e, host) => { const a = e.getBoundingClientRect(), b = host.getBoundingClientRect(); return { l: a.left - b.left, r: a.right - b.left, t: a.top - b.top, b: a.bottom - b.top, w: a.width, h: a.height }; };
  /** A hand on a line. */
  const signature = () => { const s = svg('svg', { class: 'hand', viewBox: '0 0 230 74', 'aria-hidden': 'true' }); svg('path', { pathLength: 1, d: 'M10 56C22 40 40 8 47 11c8 4-20 52-15 54 6 2 18-34 27-33 6 1-6 22 0 23 7 1 10-20 17-20 6 0-4 19 2 20 8 1 9-37 20-46 5-3 5 5-2 20-6 13-12 27-5 27 8 0 9-18 17-18 7 0 1 14 6 15 7 1 8-15 15-15 5 0 0 12 5 13 9 2 18-20 27-18 6 2-5 16 3 17 14 2 30-12 57-16' }, s); return s; };
  // The frame the prototypes are tried in passes on the page, not what stands behind its #: that goes with the browser's own notes.
  const KEY = 'athena-line-goes-to';
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href*=".html#"]'); try { a ? sessionStorage.setItem(KEY, a.getAttribute('href').split('#')[1]) : 0; } catch { /* then the page opens at its top */ } }, true);
  let went = ''; try { went = sessionStorage.getItem(KEY) || ''; sessionStorage.removeItem(KEY); } catch { /* nothing was passed on */ }
  if (went && !location.hash) requestAnimationFrame(() => { const e = document.getElementById(went); if (e) e.scrollIntoView(); });
  window.LINE = { passed: () => went, el, svg, string, wire, reader, pulse, inside, trace, signature, calm };
})();
