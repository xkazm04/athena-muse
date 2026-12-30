// What the four pages of "One day" share: the sky and the way its light changes, her birds, the header, and the evening every page ends with.
//   B.sky(t)      0 is day, 1 dusk, 2 night, and everything between: the page's text turns when the sky does
//   B.go(light)   lets the sky travel there; B.turn(fn) hears t while it does
//   B.bird(name)  one of her swallows as a drawing; <i data-bird="you"> is filled when the page opens
(function () {
  'use strict';
  const root = document.documentElement, body = document.body, calm = matchMedia('(prefers-reduced-motion: reduce)').matches, page = body.dataset.page;
  // traced from the drawing she was made after (docs/concepts/personal-agent/look/flock-day.webp)
  const BIRDS = {
    you: { w: 100, h: 95.3, d: 'M99.6 0L100 0.2L98.6 1.2L98 3.1L93.9 8.1L92.2 10.9L89.3 17.7L87.4 24.7L86.8 28.2L86.5 37.3L85.6 45.8L84.8 48L83.1 50.4L82.2 52.8L78.8 58.4L70.9 66.2L63.9 71.4L60.2 73.4L57.3 75.7L53.6 76.6L51.2 78.6L48 77.6L47.1 77.7L42.9 79.9L37.1 82.2L34.9 82.7L32.5 83.9L28.8 86.7L25.9 87.7L23.5 89.6L19 92.3L16.6 93.2L14.2 95.2L11.9 95.3L12.3 93.9L15 92.6L18.8 88.6L22 86.6L24.2 83.6L30 77.9L31.1 76.3L31.2 75.5L30.5 74.9L29 74.9L25.7 75.9L23.5 77.2L18.5 78.3L11.5 82.1L7.8 82.6L3.3 82.7L0.7 84.4L0.2 84.1L0 83.3L0.5 81.2L8.5 76.4L17.4 71.9L22.9 68.4L35.5 58L44.5 48.7L52.1 41.5L55.6 38.9L59.1 37L61 35.3L63.6 32.7L64.5 31.4L65.2 28.6L66.3 26.4L66.8 23.8L68.7 18.1L70.5 16.2L72.4 13.3L75.6 10.1L79.6 8.4L88.1 7L95.5 3Z' },
    fly1: { w: 100, h: 59.7, d: 'M52.5 0L54.7 1.2L61.7 6.6L66.4 10.7L70.5 14.6L79.2 24.3L84.1 31.7L86 35.8L86.5 38.2L86.2 41.2L86.2 44.8L87 48.1L88.4 49.4L92.6 50.4L94.8 51.6L96.4 53.5L97.2 56.2L99.5 58.2L100 59L100 59.5L99.4 59.7L97 58.2L93.2 57.3L87.6 57.4L86.2 57.1L84.3 56.5L79.7 56.7L75.2 56.3L69.9 54.9L67 53.9L61.3 51.1L57.6 50.7L50.8 49.5L37.9 47.9L26.2 47.1L0 46.5L11.7 45.6L39.1 45.6L48.2 45.4L49.9 44.4L50 44L49.6 43.5L44.9 39.9L20.8 25.3L11.5 18.8L9 16.8L10 17.1L20.3 23.5L30.5 29.4L39.5 34.1L51.9 39.8L62.2 43.8L63.7 44L70.1 43.8L70.6 43.4L70 42.2L70.5 41.1L70.2 39.9L70.5 38.7L69.9 37.4L70.2 36.3L69.1 33.4L69.8 32.1L67.4 30.2L67.1 29.5L67.2 29.1L67.5 29L69.2 29.6L69.6 29.4L69.6 29.1L69 28.3L66.4 26.8L65.6 25.8L65.6 25.4L65.9 25.3L67.9 26.2L68.3 25.9L68.2 25.5L65.1 23.2L62.9 21.1L63 20.7L63.5 20.7L67.1 22.6L67.6 22.5L67.6 22.2L59.8 15.9L59.2 15.1L59.4 14.6L59.8 14.7L65.3 18.1L65.8 18.1L65.9 17.7L63.5 15.3L56.3 9.3L54.5 7.4L54.6 7.2L54.9 7.3L56.5 8.2L65.5 14.9L65.9 14.9L66.1 14.5L60.3 7.9L56.8 4.3L53.5 1.4Z' },
    fly2: { w: 100, h: 49.1, d: 'M43.6 0L45.5 0.4L51.2 2.7L63.1 8.2L69.3 11.7L75.4 15.7L79.7 19.2L83.1 22.7L85.1 25L85.8 26.2L86.3 28.1L85.9 30.8L86 32.1L86.7 33.6L87.4 34.6L89.5 35.9L93.3 36L95.3 36.8L96.4 37.8L97.6 39.9L99.8 41.3L100 41.6L100 42L99.3 42.2L96.7 41.4L94.6 41.4L89.3 42.4L86.7 42.5L84.9 43L80.6 43.7L76.2 44.1L70.4 44.1L66.7 43.7L63 42.9L55.1 43.3L39.8 44.6L21.1 47.6L13.2 49.1L8 49.1L22.6 45.7L30.1 44.1L40.5 42.3L48.2 40.4L52.8 39.5L54.5 38.4L55.2 38L55.2 37.6L52.9 36.7L52.3 35.5L51.6 34.9L40.8 31L34.5 28.9L22.1 25.2L11.4 22.5L3.2 20.7L0.6 20L0 19.7L0.6 19.5L1.9 19.6L6 20.3L23.3 24L64.2 34.4L66.7 34.9L70.3 34.3L70.5 33.9L70 32.8L70.7 31.7L70 30.6L70.5 29.6L69.9 28.3L70.4 27.2L69.5 26.2L69.4 24.9L68.3 24.3L68.6 23.4L68.5 23L66 21.3L66.1 20.9L67.3 20.7L67.4 20.2L66.6 19.7L65 19.3L64.4 18.7L64.6 18.5L66.3 18.7L66.6 18.3L65.6 17.7L61 15.9L60.4 15.4L60.5 15.1L60.9 15L64.2 16L64.6 15.8L64.6 15.4L60 13.3L56.6 11.5L56.3 11L56.8 10.8L60.9 12.2L61.2 11.8L61 11.4L59.3 10.4L53.8 8L51.3 6.6L51.1 6.3L51.4 6.2L55 7.2L55.4 7L55.2 6.6L53.8 5.7L45.1 1.3L44 0.6Z' },
    fly3: { w: 100, h: 72.8, d: 'M11.5 0L31.1 0.1L42 1L54.2 2.8L59.3 3.9L65.4 5.5L70.1 7.3L73.4 9.7L76.1 12.9L78 14.6L81.2 16.4L83.3 16.2L88.2 13.4L90.7 12.6L92.1 12.6L93.6 13L96.3 14L99.3 14L100 14.5L99.9 14.9L99.5 15.4L96.3 16.2L93.8 17.7L86.7 24.6L78.2 30.5L72.7 33.2L68.6 34.8L62.9 36L57 39.4L52.4 41.4L39.2 48.5L25.2 57.2L2.3 72.7L1.8 72.8L2 72.4L5 69.9L29.3 52.4L43.3 42.7L47.5 39.3L47.7 38.9L47.4 38.5L46.1 38.8L45.1 38L44 37.9L21.5 42.4L9 45.5L6.7 45.7L6.4 45.6L6.6 45.4L13.3 43.3L38.1 36.7L54.8 31.4L58.4 29.9L62.9 26L63.4 25L63 24.5L61.4 24.1L59.9 22.7L58 22L57.1 20.7L55.5 20.2L54.7 18.9L53.2 18.4L51.8 16.9L49 16.2L47.7 14.5L43.7 13.9L43.3 13.5L43.1 12.5L42.6 12.1L37.9 11.9L37.4 11.4L37.4 10.2L36.8 9.8L30.5 9.9L29.2 9.7L28.6 9.2L29.3 8.6L29.3 8.2L28.7 7.7L23.4 7.4L22.7 7.2L22.5 6.6L23.3 5.7L22.8 5.2L15.5 4.9L13.1 4.6L12.7 4.2L13.1 3.8L18 3.3L18.3 2.9L17.8 2.4L0.3 1.3L0 1L0.3 0.5L2.8 0.1Z' },
    sit: { w: 100, h: 72.3, d: 'M80.3 0L83.7 0.1L94 4L98.9 4.6L100 5.9L98.6 8.1L91.7 9.9L89.2 12.4L86.3 17L85.7 18.9L86.7 23.1L86.2 28.8L84.5 34.1L81.3 40.2L77.9 44.3L70.4 50.8L57.8 59L53.6 62.7L51.7 63.1L46.7 62.4L43.7 62.7L36.1 66.8L31.8 71.4L30.3 72.1L24.7 72.3L23.9 70.7L24.7 68.5L28.1 64.6L28.1 63.2L26.9 62.4L19.7 65.1L11.7 67L6.7 69.5L3.6 72.1L0.4 71.7L0 70.7L0.7 69.2L7.1 64.5L10.5 62.9L23.1 53.5L28.8 48.3L43 32L51.7 24.8L62.7 17.4L67.6 8.6L70.4 5.2L73.8 2.5Z' },
    fly5: { w: 100, h: 82.7, d: 'M32.3 0.1L49.9 0L57.7 1.3L64.9 4.1L69 6.3L71.6 8.4L73 8.9L74.7 8.2L79.9 4.2L86.9 1.3L88.9 1.4L94.1 3.1L98.7 2.7L99.7 3.3L100 4.3L98.7 5.3L93.5 6.1L86.9 11L84.7 13.3L82.3 17.9L78.7 22.5L71.3 29.7L66.4 33.3L57.7 38.1L52.8 38.2L50.8 39.1L40.4 48.4L32 55.2L12.6 72.7L0.6 82.7L6.3 74.8L17 64.1L33.1 46.5L34 44.8L33.4 43.7L31.4 43.7L23.9 47.5L14.4 50.8L10.6 50.3L3.4 52.3L1.5 52.1L1.5 51.4L12.3 46.1L26.2 40.5L38.6 33.6L48.7 24.3L50.1 21.9L49.3 21L46.4 19.7L40.9 15.7L33.7 13.3L30.5 10.3L26.2 9.6L23.6 8.6L20.9 9.4L21.3 7.5L20.1 6.5L12.6 6.3L3.7 6.9L0 6.3L4.8 4.1Z' }
  };
  const bird = n => { const b = BIRDS[n]; return `<svg class="bird" viewBox="0 0 ${b.w} ${b.h}" aria-hidden="true" focusable="false"><path d="${b.d}"/></svg>`; };

  const sky = document.createElement('div'); sky.className = 'sky'; sky.setAttribute('aria-hidden', 'true');
  sky.innerHTML = '<i class="s-day"></i><i class="s-gold"></i><i class="s-dusk"></i><i class="s-glow"></i><i class="s-night"></i><b class="sunbox"><i class="sun"></i></b>'; body.prepend(sky);
  const [day, gold, dusk, glow, night] = sky.children, sun = sky.querySelector('.sun'), hear = [];
  const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, AT = { day: 0, dusk: 1, night: 2 };
  let t = AT[SITE.light], run = 0, ember = 0;
  const lightAt = x => x < .5 ? 'day' : x < 1.5 ? 'dusk' : 'night';
  /** ember: how much of the evening still stands on the horizon at dusk, 0..1. sink: where the sun is, 0 high, 1 gone, null not there. */
  function paint(x, { afterglow = ember, sink = null } = {}) {
    t = x; ember = afterglow; gold.style.opacity = ss(.04, .40, x) * (1 - ss(.62, .80, x)); dusk.style.opacity = ss(.40, .74, x); glow.style.opacity = ss(.44, .62, x) * (1 - ss(1.15, 1.72, x)) * ember; night.style.opacity = ss(1.12, 1.7, x);
    sun.style.opacity = sink === null ? 0 : ss(0, .16, sink); if (sink !== null) sun.style.transform = `translateY(${(sink * 100).toFixed(2)}%)`;
    root.toggleAttribute('data-gold', x > .14 && x < .5 && SITE.light === 'day'); for (const f of hear) f(x);
  }
  function show(x, o) { paint(x, o); if (!SITE.held) SITE.set(lightAt(x)); }
  function go(l, ms = 1500) { cancelAnimationFrame(run); const a = t, b = AT[l], t0 = performance.now(); if (calm) return show(b); const step = now => { const k = Math.min(1, (now - t0) / ms), e = k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2; show(a + (b - a) * e); if (k < 1) run = requestAnimationFrame(step); }; run = requestAnimationFrame(step); }
  window.B = { calm, bird, ss, sky: show, paint, go, lightAt, AT, get t() { return t; }, turn(f) { hear.push(f); f(t); }, stop() { cancelAnimationFrame(run); } };

  // ---------- the header and the evening at the foot ----------
  const NAV = [['athenas', 'The eleven'], ['examples', 'Examples']];
  const head = document.createElement('header'); head.className = 'head';
  head.innerHTML = `<a class="home" href="index.html"${page === 'index' ? ' aria-current="page"' : ''}><span class="mark"></span>Athena</a><nav aria-label="Pages">${NAV.map(([p, n]) => `<a href="${p}.html"${p === page ? ' aria-current="page"' : ''}>${n}</a>`).join('')}${page === 'try' ? '<a href="try.html" aria-current="page">Ask for a key</a>' : '<a class="ask" href="try.html">Ask for a key</a>'}</nav>`;
  sky.after(head);
  const foot = document.createElement('footer'); foot.className = 'foot';
  foot.innerHTML = `<div class="evening" aria-hidden="true">${[['fly3', 12, 20, 118], ['fly5', 23, 44, 62], ['fly1', 31, 14, 74], ['fly2', 39, 36, 46], ['fly5', 47, 22, 34], ['fly3', 55, 40, 28], ['fly1', 61, 28, 20]].map(([n, x, y, w]) => `<span style="left:${x}%;top:${y}%;width:max(${(w/14.4).toFixed(2)}vw,${Math.round(w*.42)}px)">${bird(n)}</span>`).join('')}</div>
  <div class="ground"><div class="wirebirds" aria-hidden="true">${bird('sit').repeat(4)}</div><i class="wire"></i>
  <div class="footin"><p class="big">Athena is a free desktop app, and open source.</p>
  <p><a href="https://github.com/xkazm04/athena-muse">github.com/xkazm04/athena-muse</a><br>Licence: Apache-2.0</p>
  <p>What she knows about you is a folder on your computer. In a trial we keep how much was used and when, never the words.</p>
  <p>In development, for invited people, and only on Windows 11 so far. Pictures show the real app on invented data, or a design study.</p></div></div>`;
  body.append(foot);
  for (const i of document.querySelectorAll('[data-bird]')) i.innerHTML = bird(i.dataset.bird);
  SITE.marks();
  // a light fixed from outside: the page keeps it
  SITE.on(({ light }) => { root.toggleAttribute('data-held', !!SITE.held); if (page !== 'index' && lightAt(t) !== light) go(light, 500); });
  paint(t);
})();
