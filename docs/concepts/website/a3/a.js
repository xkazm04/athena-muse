// The line. Shared furniture, geometry and the stage.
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
      el('p', 'In development. By invitation, on Windows 11 only so far. The installer is unsigned, so Windows will ask if you trust it. App pictures use invented data.'),
      el('nav', [
        el('a', 'Source on GitHub', { href: 'https://github.com/xkazm04/athena-muse' }),
        el('a', 'Apache-2.0', { href: 'https://github.com/xkazm04/athena-muse/blob/main/LICENSE' }),
        el('a', 'What is kept', { href: 'try.html#kept' })
      ], { 'aria-label': 'More' })
    ])
  ]);
  document.body.append(foot);
  SITE.marks();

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
    const s = svg('svg', { class: 'wire', 'aria-hidden': 'true' }); host.prepend(s); let last = '';
    function draw() {
      const ways = plan(); if (!ways) return; s.setAttribute('width', host.clientWidth); s.setAttribute('height', host.clientHeight);
      const parts = ways.flatMap(w => { const r = w.r ?? 90, c = w.cls || '', main = w.d || trace(w.pts, r); return [[main, 'glow ' + c], ...(w.d || w.strands === false ? [] : [.62, .8, 1.2, 1.42].map(f => [trace(w.pts, r * f), 'strand ' + c])), [main, 'core ' + c]]; });
      const now = JSON.stringify(parts); if (now === last) return; last = now; s.replaceChildren(...parts.map(([d, cls]) => svg('path', { d, class: cls })));
    }
    new ResizeObserver(draw).observe(host); document.fonts.ready.then(draw); draw(); return { draw, svg: s };
  }
  /** Where an element is inside a host. */
  const inside = (e, host) => { const a = e.getBoundingClientRect(), b = host.getBoundingClientRect(); return { l: a.left - b.left, r: a.right - b.left, t: a.top - b.top, b: a.bottom - b.top, w: a.width, h: a.height }; };
  /** A hand on a line. */
  function signature() {
    const s = svg('svg', { class: 'hand', viewBox: '0 0 230 74', 'aria-hidden': 'true' });
    // Reveal the ink with a single translating window. The stroke itself never changes.
    const mask = svg('clipPath', {id:'writing'}, svg('defs',{},s));
    svg('rect',{width:230,height:74},mask);
    svg('path', { 'clip-path':'url(#writing)', d: 'M10 56C22 40 40 8 47 11c8 4-20 52-15 54 6 2 18-34 27-33 6 1-6 22 0 23 7 1 10-20 17-20 6 0-4 19 2 20 8 1 9-37 20-46 5-3 5 5-2 20-6 13-12 27-5 27 8 0 9-18 17-18 7 0 1 14 6 15 7 1 8-15 15-15 5 0 0 12 5 13 9 2 18-20 27-18 6 2-5 16 3 17 14 2 30-12 57-16' }, s);
    return s;
  }
  const $ = id => document.getElementById(id);
  const phone = matchMedia('(max-width: 760px)');
  const behavior = calm ? 'instant' : 'smooth';
  function move(to, block = 'start') {
    to.focus({ preventScroll: true });
    to.scrollIntoView({ behavior, block });
  }
  // The same arrow is set in type on all four pages.
  function arrow(turn = 0) {
    const s = svg('svg', { class: 'arrow', viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    svg('path', { d: 'M2 12H21M13 4l8 8-8 8', transform: 'rotate(' + turn + ' 12 12)' }, s);
    return s;
  }
  document.querySelectorAll('a.go,.key[href]').forEach(a => a.append(arrow(-45)));

  function group(parent) {
    parent.addEventListener('keydown', e => {
      const buttons = [...parent.querySelectorAll('button:not(:disabled)')];
      const i = buttons.indexOf(e.target), d = {ArrowRight:1,ArrowDown:1,ArrowUp:-1,ArrowLeft:-1}[e.key];
      if (i < 0 || !d && !['Home','End'].includes(e.key)) return;
      e.preventDefault();
      const b = buttons[d ? (i + d + buttons.length) % buttons.length : e.key === 'Home' ? 0 : buttons.length-1];
      b.click();
      b.focus({preventScroll:true});
    });
  }

  // Put an accent in flight. All sampling happens at the press.
  function travel(path, reverse = false, duration = 800) {
    if (calm || !path) return;
    const host = path.ownerSVGElement.parentNode;
    host.querySelector('.pulse')?.remove();
    const dot = el('i.pulse', null, {'aria-hidden':true});
    host.append(dot);
    const length = path.getTotalLength(), steps = Math.ceil(length/8) || 1;
    const frames = Array.from({length:steps+1}, (_,i) => {
      const f = i/steps, p = path.getPointAtLength(length * (reverse ? 1-f : f));
      return {transform:'translate('+p.x+'px,'+p.y+'px)', opacity:Math.min(1,f*12,(1-f)*12)};
    });
    dot.animate(frames,{duration,easing:'ease-in-out'}).onfinish = () => dot.remove();
  }
  // Measure the horizon after layout. The phone can put the words below it.
  function stage(form, placement, ready) {
    const base = $('base'), box = base.closest('.stage');
    const place = () => {
      const c = $('her');
      const p = placement();
      return { line: (base.getBoundingClientRect().top-c.getBoundingClientRect().top)/c.clientHeight, ...p };
    };
    let her;
    const fit = () => her?.place(place());
    const sizes = new ResizeObserver(fit);
    sizes.observe(box);
    sizes.observe($('her'));
    addEventListener('resize', fit);
    SITE.on(({light}) => her?.light(light));
    alive($('her'), {form, light:SITE.light, showLine:0, ...place()}).then(h => {
      her = h;
      h.light(SITE.light);
      fit();
      ready?.(h);
    });
    return {fit, get her(){return her}};
  }
  function portrait(k, host, hover = true) {
    const c = el('canvas',null,{width:288,height:352,'aria-hidden':true});
    host.prepend(c);
    const f = film(c,k,SITE.light,{hover});
    SITE.on(({light}) => f.show(k,light));
    return f;
  }
  function connect(plan) {
    const main = $('main');
    const rect = x => inside(typeof x === 'string' ? $(x) : x, main);
    return wire(main, () => {
      const W = main.clientWidth, L = phone.matches ? 13 : Math.max(19, W*.024);
      return plan({W,L,R:W-L,B:rect('base').t,rect});
    });
  }
  // The frame the prototypes are tried in passes on the page, not what stands behind its #: that goes with the browser's own notes.
  const KEY = 'athena-line-a3-goes-to';
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href*=".html#"]'); try { a ? sessionStorage.setItem(KEY, a.getAttribute('href').split('#')[1]) : 0; } catch { /* then the page opens at its top */ } }, true);
  let went = ''; try { went = sessionStorage.getItem(KEY) || ''; sessionStorage.removeItem(KEY); } catch { /* nothing was passed on */ }
  if (went && !location.hash) requestAnimationFrame(() => { const e = document.getElementById(went); if (e) e.scrollIntoView(); });
  window.LINE = { passed: () => went, el, svg, wire, inside, signature, calm, $, phone, behavior, move, arrow, group, travel, stage, portrait, connect };
})();
