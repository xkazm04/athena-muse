// "The line": header, end and footer of every page, and the line itself. LINE.string is a stretch somebody stands on (it can be plucked,
// and swings with her voice); LINE.wire draws the rest of it down a page; LINE.run sends a light along it: that is how an answer, a sentence
// or a signature gets from one place to another. LINE.rooms lets the one living Athena of a page move to the place one is reading.
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg', calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wait = ms => new Promise(r => setTimeout(r, calm ? 0 : ms));
  const svg = (tag, set = {}, into) => { const e = document.createElementNS(NS, tag); for (const k in set) e.setAttribute(k, set[k]); if (into) into.append(e); return e; };
  /** A small element: el('p.lead', 'text') or el('ul', [children]). Text is always set as text. */
  function el(name, inside, set = {}) {
    const [tag, ...cls] = name.split('.'), e = document.createElement(tag || 'div'); if (cls.length) e.className = cls.join(' ');
    for (const k in set) k.startsWith('on') ? e.addEventListener(k.slice(2), set[k]) : e.setAttribute(k, set[k]);
    if (Array.isArray(inside)) e.append(...inside.filter(x => x != null)); else if (inside != null) e.textContent = inside; return e;
  }
  const here = (location.pathname.split('/').pop() || 'index.html').replace('.html', '') || 'index', phone = matchMedia('(max-width:720px)');
  const margin = () => parseFloat(getComputedStyle(document.querySelector('.foot')).paddingLeft);

  // ---------- header and footer ----------
  const link = (to, name) => el('a', name, { href: to + '.html', ...(here === to ? { 'aria-current': 'page' } : {}) });
  document.body.prepend(el('header.top', [
    el('a.brand', [el('span.mark'), el('span', 'Athena')], { href: 'index.html', 'aria-label': 'Athena, home' }),
    el('nav', [link('athenas', 'Athenas'), link('examples', 'Examples')], { 'aria-label': 'Pages' }),
    here === 'try' ? null : el('a.key.tab.go', 'Ask for a key', { href: 'try.html' })
  ]));
  document.body.append(el('footer.foot', [
    el('div.foot-in', [
      el('p', 'Athena is in development and open to invited people, on Windows 11 so far. Pictures show the real app on invented data.'),
      el('nav', [
        el('a', 'Source on GitHub', { href: 'https://github.com/xkazm04/athena-muse' }),
        el('a', 'Licence: Apache-2.0', { href: 'https://github.com/xkazm04/athena-muse/blob/main/LICENSE' }),
        el('a', 'What is kept', { href: 'try.html#kept' })
      ], { 'aria-label': 'More' })
    ])
  ]));
  SITE.marks();
  // on the way down the key goes out of the way of what one reads, and comes back with the first step up
  { const key = document.querySelector('.key'); let was = scrollY; if (key) addEventListener('scroll', () => { const y = scrollY; if (Math.abs(y - was) < 6) return; key.classList.toggle('up', y > was && y > 200); was = y; }, { passive: true }); }

  // ---------- which of the eleven stands on this site: chosen on the Athenas page, kept by this browser ----------
  const WHO = 'athena-line-form'; let form = 'flock'; try { form = localStorage.getItem(WHO) || form; } catch { /* then it is the flock */ } if (!window.FORMS || !FORMS[form]) form = 'flock';
  /** Her own tones, where she has some; by day the page's own ink stays. */
  function tone(f = form) { const t = SITE.light !== 'day' && FORMS[f].tone; for (const k of ['cool', 'hot', 'you']) t ? document.documentElement.style.setProperty('--' + k, t[k]) : document.documentElement.style.removeProperty('--' + k); }

  // ---------- a stretch somebody stands on ----------
  /** string(box, { y: () => px, to: () => px }): a taut line across `box`. It is still until it is touched or she speaks. */
  function string(box, { y, to = () => box.clientWidth, open = () => false, from = () => 0 }) {
    const s = svg('svg', { class: 'string', 'aria-hidden': 'true' }, box), id = 'g' + Math.random().toString(36).slice(2, 7), g = svg('linearGradient', { id, gradientUnits: 'userSpaceOnUse' }, svg('defs', {}, s));
    const stops = [[0, 0], [.16, 1], [.84, 1], [1, 0]].map(([at, o]) => svg('stop', { offset: at, 'stop-color': 'var(--cool)', 'stop-opacity': o }, g)); // open: the wire takes over at its right end
    const glow = svg('path', { class: 'glow', stroke: `url(#${id})` }, s), core = svg('path', { class: 'core', stroke: `url(#${id})` }, s);
    let modes = [], t0 = 0, run = 0, hum = 0, W = 0, Y = 0, X = 0, was = null;
    const put = d => { core.setAttribute('d', d); glow.setAttribute('d', d); };
    function draw(now) {
      const t = (now - t0) / 1000; let d = `M${X} ${Y}`, most = 0;
      if (modes.length || hum) { const n = 72, amp = modes.map((a, i) => a * Math.cos((i + 1) * 15 * t) * Math.exp(-(1.1 + i * .55) * t));
        for (let i = 1; i <= n; i++) { const u = i / n; let v = 0; amp.forEach((a, k) => { v += a * Math.sin((k + 1) * Math.PI * u); });
          if (hum === 1) v += Math.sin(Math.PI * u) * (4.6 * Math.sin(u * 38 - now / 90) + 3 * Math.sin(u * 23 + now / 130)); else if (hum === 2) v += Math.exp(-((u - .5) ** 2) * 26) * 11 * Math.sin(u * 84 - now / 70) * (.55 + .45 * Math.sin(now / 330)); else if (hum === 3) v += Math.sin(Math.PI * u) * 5 * Math.sin(u * 7 - now / 620);
          most = Math.max(most, Math.abs(v)); d += `L${(X + u * (W - X)).toFixed(1)} ${(Y + v).toFixed(2)}`; } }
      else d += `H${W}`;
      put(d); if (!hum && (t > 5 || most < .12)) { modes = []; put(`M${X} ${Y}H${W}`); run = 0; return; } run = requestAnimationFrame(draw);
    }
    const wake = () => { if (!run) run = requestAnimationFrame(draw); };
    function size() { X = from(); W = Math.max(X + 1, to()); Y = y(); g.setAttribute('x1', X); g.setAttribute('x2', W); stops[3].setAttribute('stop-opacity', +open()); s.setAttribute('width', box.clientWidth); s.setAttribute('height', box.clientHeight); draw(performance.now()); }
    new ResizeObserver(size).observe(box); size();
    const me = {
      size, pluck(at = .5, a = 9) { if (calm) return; const p = Math.min(.94, Math.max(.06, at)); modes = []; for (let n = 1; n <= 7; n++) modes.push(2 * a / (n * n * Math.PI * Math.PI * p * (1 - p)) * Math.sin(n * Math.PI * p)); t0 = performance.now(); wake(); },
      /** What she does, as the line shows it: 1 her voice, 2 yours, 3 she thinks, 0 still. */ hum(kind) { hum = calm ? 0 : +kind; t0 = performance.now(); if (hum) wake(); }
    };
    box.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; const b = box.getBoundingClientRect(), now = e.clientY - b.top - Y, x = e.clientX - b.left; if (was !== null && Math.sign(was) !== Math.sign(now) && x < W && x > X) me.pluck((x - X) / (W - X), Math.min(13, 4 + Math.abs(now - was) * .5) * Math.sign(now || 1)); was = now; });
    box.addEventListener('pointerleave', () => { was = null; });
    return me;
  }

  // ---------- the rest of the line ----------
  /** A way through points with rounded corners; a point may ask for a tighter one: [x, y, r]. */
  function trace(p, r) {
    let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`; const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    for (let i = 1; i < p.length - 1; i++) { const a = p[i - 1], b = p[i], c = p[i + 1], q = Math.min((b[2] ?? 1 / 0) * r / (p.r || r), r, far(a, b) / (i > 1 ? 2 : 1), far(b, c) / (i < p.length - 2 ? 2 : 1)), u = q / far(a, b), v = q / far(b, c);
      d += `L${(b[0] + (a[0] - b[0]) * u).toFixed(1)} ${(b[1] + (a[1] - b[1]) * u).toFixed(1)}Q${b[0].toFixed(1)} ${b[1].toFixed(1)} ${(b[0] + (c[0] - b[0]) * v).toFixed(1)} ${(b[1] + (c[1] - b[1]) * v).toFixed(1)}`; }
    const z = p[p.length - 1]; return d + `L${z[0].toFixed(1)} ${z[1].toFixed(1)}`;
  }
  /** wire(host, plan): plan() gives ways [{ pts, r, cls }]. In every bend the line opens into its strands, as in the app's maps. */
  function wire(host, plan) {
    const s = svg('svg', { class: 'wire', 'aria-hidden': 'true' }); host.prepend(s); const heard = []; let last = '';
    function draw() {
      const ways = plan(); if (!ways) return; s.setAttribute('width', host.clientWidth); s.setAttribute('height', host.clientHeight);
      const parts = ways.flatMap(w => { const r = w.r ?? 90; w.pts.r = r; const c = w.cls || '', main = trace(w.pts, r); return [...(w.glow === false ? [] : [[main, 'glow ' + c]]), ...(w.strands === false ? [] : [.62, .8, 1.2, 1.42].map(f => [trace(w.pts, r * f), 'strand ' + c])), [main, `core ${w.way ? 'way ' : ''}${c}`]].map(p => w.t ? [p[0], p[1] + ' tone', w.t] : p); });
      const now = JSON.stringify(parts); if (now === last) return; last = now; s.replaceChildren(...parts.map(([d, cls, t]) => svg('path', { d, class: cls, ...(t ? { style: '--t:' + t } : {}) })));
      for (const f of heard) f([...s.querySelectorAll('.way')]);
    }
    new ResizeObserver(draw).observe(host); document.fonts.ready.then(draw); draw(); return { draw, svg: s, on(f) { heard.push(f); f([...s.querySelectorAll('.way')]); } };
  }
  /** The reader as a warm light on the line: it runs along to where one is reading, and stops there. */
  function reader(host, w) {
    const dot = el('i.reader', null, { 'aria-hidden': 'true' }); host.append(dot); let table = [], at = 0, run = 0;
    const goal = () => { const y = scrollY + innerHeight * .6 - (host.getBoundingClientRect().top + scrollY); let i = 0; while (i < table.length - 1 && table[i + 1][2] <= y) i++; if (scrollY + innerHeight >= document.documentElement.scrollHeight - 160) i = table.length - 1; return i; };
    const put = () => { const i = Math.floor(at), a = table[i], b = table[Math.min(i + 1, table.length - 1)], f = at - i; if (a) dot.style.transform = `translate(${a[0] + (b[0] - a[0]) * f}px,${a[1] + (b[1] - a[1]) * f}px)`; };
    const step = () => { const d = goal() - at; if (Math.abs(d) < .05) { at = goal(); put(); run = 0; return; } at += calm ? d : Math.sign(d) * Math.max(.05, Math.min(Math.abs(d), Math.abs(d) * .09)); put(); run = requestAnimationFrame(step); };
    const go = () => { if (!run && table.length) run = requestAnimationFrame(step); };
    w.on(paths => { table = []; let low = 0; for (const path of paths) { const all = path.getTotalLength(), n = Math.ceil(all / 14); for (let i = 0; i <= n; i++) { const q = path.getPointAtLength(all * i / n); low = Math.max(low, q.y); table.push([q.x, q.y, low]); } } at = Math.min(at, Math.max(0, table.length - 1)); put(); go(); });
    addEventListener('scroll', go, { passive: true }); return dot;
  }
  /** Sends a light along a way (path data, in the coordinates of `host`). `hers`: it is her light, not the person's. */
  function run(host, d, { ms = 700, hers = false } = {}) {
    if (calm) return Promise.resolve();
    const path = svg('path', { d }), all = path.getTotalLength(), box = el('div.spark' + (hers ? '.hers' : ''), Array.from({ length: 9 }, () => el('i')), { 'aria-hidden': 'true' }); host.append(box); const t0 = performance.now(), dots = [...box.children], tail = Math.min(150, all * .3);
    return new Promise(done => { const step = now => { const u = Math.min(1, (now - t0) / ms), e = u < .5 ? 2 * u * u : 1 - (2 - 2 * u) ** 2 / 2, head = e * all, fast = Math.sin(Math.PI * u); dots.forEach((o, i) => { const q = path.getPointAtLength(Math.max(0, head - i / 8 * tail * fast)); o.style.transform = `translate(${q.x}px,${q.y}px) scale(${1.1 - i * .095})`; o.style.opacity = i ? .55 - i * .055 : 1; }); if (u < 1) return requestAnimationFrame(step); box.remove(); done(); }; requestAnimationFrame(step); });
  }
  /** Some of her films reach the edge of their picture: their sides are let down once, so that several can stand close. */
  const soft = (c, side = .13) => { const g = c.getContext('2d'), w = c.width, m = g.createLinearGradient(0, 0, w, 0); for (const [at, a] of [[0, 0], [side, 1], [1 - side, 1], [1, 0]]) m.addColorStop(at, `rgba(0,0,0,${a})`); g.globalCompositeOperation = 'destination-in'; g.fillStyle = m; g.fillRect(0, 0, w, c.height); g.globalCompositeOperation = 'source-over'; };
  /** Where an element is inside a host. */
  const inside = (e, host) => { const a = e.getBoundingClientRect(), b = host.getBoundingClientRect(); return { l: a.left - b.left, r: a.right - b.left, t: a.top - b.top, b: a.bottom - b.top, w: a.width, h: a.height }; };

  // ---------- one living Athena, several places ----------
  /** rooms(canvas, [{ box, place(), state, taut }]): she is where one is reading. The first is where she wakes. */
  function rooms(canvas, list, options = {}) {
    let her = null, now = list[0], held = null; const heard = [];
    const seen = r => { const b = r.box.getBoundingClientRect(); return b.height ? Math.max(0, Math.min(innerHeight, b.bottom) - Math.max(0, b.top)) / Math.min(b.height, innerHeight) : 0; };
    function go(r) { if (!her || !her.live || r === now) return; now.taut?.hum(0); now = r; canvas.style.transition = 'none'; canvas.style.opacity = 0; r.box.prepend(canvas); her.place(r.place()); her.state(r.state || 'idle'); requestAnimationFrame(() => requestAnimationFrame(() => { canvas.style.transition = 'opacity .4s'; canvas.style.opacity = 1; })); }
    function look() { if (held) return go(held); let best = now, much = seen(now); if (much) much += .25; for (const r of list) if (r !== now && seen(r) > much) { best = r; much = seen(r); } go(best); }
    addEventListener('scroll', look, { passive: true });
    const place = () => her?.place(now.place()); addEventListener('resize', place);
    alive(canvas, { form, light: SITE.light, showLine: 0, ...now.place(), ...options }).then(h => { her = h; SITE.on(({ light }) => { h.light(light); }); look(); for (const f of heard) f(h); });
    return { place, get now() { return now; }, get her() { return her; }, on(f) { her ? f(her) : heard.push(f); }, /** Keeps her in one place, as long as a window is open over the page. */ hold(r) { held = r; look(); }, add(r) { list.push(r); return r; } };
  }
  /** How she stands with her face at x: the flock flies in from the left, the others are looked at from the front. */
  const stand = (x, more) => ({ x, zoom: 1, span: 0, top: 70, ...more });

  /** She never stands behind the words at her right: how far she reaches is counted in her own size. Gives x. */
  const clear = (tall, words, W, most) => Math.min(most, (words - 26 - tall * ({ flock: 296 / 663, eclipse: .82 }[form] || 480 / 1330)) / W);

  // ---------- the end of a page ----------
  /** The line through the ring of her mark, and what hangs from it: a key. */
  function bow(title, text, second, first = ['Ask for a key', 'try.html']) {
    const ring = svg('svg', { class: 'ring', viewBox: '0 0 304 352', 'aria-hidden': 'true' }); for (const [d, w, o] of [[0, 30, .07], [0, 16, .09], [-15, .8, .5], [-9, .8, .6], [0, 4.5, 1], [8, .8, .6], [15, .8, .42], [23, .7, .25]]) svg('ellipse', { cx: 152, cy: 176, rx: 128 + d, ry: 150 + d, 'stroke-width': w, opacity: o, ...(o === 1 ? { style: 'stroke:var(--hot)' } : {}) }, ring);
    const box = el('section.bow', [ring, el('h2', title), el('div.hang', [el('a.tab.go', first[0], { href: first[1] }), second ? el('a.tab', second[0], { href: second[1] }) : null]), el('p.lead', text)], { id: 'end' });
    document.querySelector('main').append(box); return box;
  }
  /** Where the line goes at the end: in from the right margin at R, through the ring, out to where the first tab hangs. */
  const bowWay = (box, main) => { const h = inside(box.querySelector('.hang'), main); return { y: h.t, end: h.l }; };

  /** The way of a hand along a line, from x = 0 to x = w; the line lies at y = 60. */
  const signature = (w, x = w * .09, k = 1.5) => { const p = [[10, 60], 'C', [22, 40], [40, 4], [47, 8], 'C', [55, 12], [26, 64], [32, 66], 'C', [38, 68], [51, 28], [60, 29], 'C', [66, 30], [54, 52], [60, 53], 'C', [67, 54], [70, 33], [77, 33], 'C', [83, 33], [73, 52], [79, 53], 'C', [87, 54], [88, 14], [99, 5], 'C', [104, 2], [104, 10], [97, 25], 'C', [91, 38], [85, 52], [92, 52], 'C', [100, 52], [101, 34], [109, 34], 'C', [116, 34], [110, 48], [115, 49], 'C', [122, 50], [123, 34], [130, 34], 'C', [135, 34], [130, 46], [135, 47], 'C', [144, 49], [155, 27], [162, 29], 'C', [168, 31], [157, 45], [165, 46], 'C', [179, 48], [195, 60], [222, 60]]; return `M0 60L${p.map(q => Array.isArray(q) ? `${(x + (q[0] - 10) * k).toFixed(1)} ${(60 + (q[1] - 60) * k * .82).toFixed(1)}` : q).join(' ')}L${w} 60`; };
  // The frame the prototypes are tried in passes on the page, not what stands behind its #: that goes with the browser's own notes.
  const KEY = 'athena-line-goes-to';
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href*=".html#"]'); try { a ? sessionStorage.setItem(KEY, a.getAttribute('href').split('#')[1]) : 0; } catch { /* then the page opens at its top */ } }, true);
  let went = ''; try { went = sessionStorage.getItem(KEY) || ''; sessionStorage.removeItem(KEY); } catch { /* nothing was passed on */ }
  if (went && !location.hash) requestAnimationFrame(() => { const e = document.getElementById(went); if (e) e.scrollIntoView(); });
  window.LINE = { passed: () => went, el, svg, string, wire, reader, run, soft, inside, trace, rooms, stand, clear, bow, bowWay, signature, calm, wait, phone, margin, tone, get form() { return form; }, keep(f) { form = f; try { localStorage.setItem(WHO, f); } catch { /* then only on this page */ } } };
})();
