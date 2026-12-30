// Athena, alive on a page. One canvas is one drawing surface; a page has at most one of these and any number of films.
//   const her = await alive(canvas, { form: 'flock', light: 'night', line: .72, x: .5, top: 70 })
//   line: how far down she stands, 0..1 of the canvas; x: where, 0..1; top: points kept free above her; zoom, span: larger, wider.
//   The canvas fills a positioned box (position: relative); her line is put beside it as <i class="herline"> (showLine: 0 leaves it out).
//   her.form('sky'); her.light('day'); her.state('listening'); her.speak('hello', { sound: true, word: (i, words) => {} })
//   film(canvas, 'sky', 'night')  a small picture of her that wakes under the pointer; .play() wakes her, .rest() lets her sleep
(function () {
  'use strict';
  const COL = { night: { bg: '#04060c', ink: '#eff4ff', cool: '#aac4ff', hot: '#f3f7ff', you: '#ffbe7a' }, dusk: { bg: '#120b0b', ink: '#fbeee2', cool: '#a5e6dd', hot: '#f2fffb', you: '#ffb858' }, day: { bg: '#f4f0e8', ink: '#0b2227', cool: '#0d5d64', hot: '#052f35', you: '#a04f12' } };
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), look = l => l === 'day' ? 'day' : 'night', wait = ms => new Promise(r => setTimeout(r, ms));
  const ROOT = '../assets/athenas/', calm = matchMedia('(prefers-reduced-motion: reduce)').matches, been = {};
  const script = src => been[src] || (been[src] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Missing file: ' + src)); document.head.append(s); }));
  const F = () => window.FORMS;

  /** Where she stands: [x of her picture's left edge, y of its top, scale], in real pixels. She stands with her base on the line. */
  function placeOf(f, o, W, H, dpr) {
    const L = o.line * H, r = F()[f], top = (o.top ?? 70) * dpr, wide = f === 'flock', across = o.span ? o.span * W / (wide ? 1100 : 900) : Infinity;
    const k = Math.min((L - top) / (r.base - r.top), across) * (o.zoom || 1);
    return [o.x * W - (wide ? (W < H ? 965 : 860) : r.mid) * k, L - r.base * k, k]; // on a phone her face stands in the middle, not her flock
  }

  window.alive = async function (canvas, options) {
    const o = { form: 'flock', light: 'night', line: .74, x: .5, showLine: 1, wake: 1, ...options };
    let host, one = null, sig = null, goal = 'idle', W = 0, H = 0, dpr = 1, last = 0, slow = 0, detail = 0, seen = true, turn = 0, clock = null, dead = false, from = 0;
    canvas.style.transition = 'opacity .28s'; canvas.style.opacity = 0; const rule = document.createElement('i'); rule.className = 'herline'; rule.style.top = o.line * 100 + '%'; if (o.showLine) canvas.after(rule);
    try { await script(ROOT + 'kit.js'); await script(ROOT + 'signal.js'); await script(ROOT + 'host.js'); host = window.makeHost(canvas, { root: ROOT, beings: ROOT + 'beings/' }); }
    catch (e) { return still(canvas, o); }
    const size = () => { const d = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight, k = Math.min(1, Math.sqrt(2560 * 1440 / Math.max(1, w * h * d * d))); dpr = d * k; const a = Math.max(2, Math.round(w * dpr)), b = Math.max(2, Math.round(h * dpr)); if (a !== W || b !== H) { W = canvas.width = a; H = canvas.height = b; } };
    function paint(s) { const c = COL[o.light], r = F()[o.form], t = o.light !== 'day' && r.tone; s.light.night = +(o.light === 'night'); s.light.dusk = +(o.light === 'dusk'); s.light.day = +(o.light === 'day'); for (const k in c) s.col[k] = rgb(t && t[k] || c[k]); }
    async function bring() {
      const mine = ++turn; canvas.style.opacity = 0; if (one) await wait(calm ? 0 : 280); if (mine !== turn || dead) return;
      const next = await host.load(o.form, look(o.light)); if (mine !== turn || dead) { next.live.free(); return; }
      if (one) one.live.free(); one = next; sig = window.makeSignal(11 + Object.keys(F()).indexOf(o.form) * 17); paint(sig.s); sig.s.calm = calm; if (calm) sig.reset(1); state(goal); canvas.style.opacity = 1; canvas.dataset.ready = o.form + '-' + o.light;
    }
    function state(k) { goal = k; if (!sig) return; if (k !== 'speaking') sig.say(null); sig.set({ wake: k === 'asleep' ? 0 : 1, hear: +(k === 'listening'), think: +(k === 'thinking') }); }
    function frame(now) {
      if (dead) return; requestAnimationFrame(frame); if (!one || !seen || document.hidden) { last = 0; return; }
      const gap = last ? now - last : 16; last = now; slow = gap > 26 ? slow + 1 : Math.max(0, slow - .5); if (slow > 50 && detail < 2) { detail++; slow = 0; } size();
      const s = sig.s; s.detail = detail; sig.tick(Math.min(.05, Math.max(.002, gap / 1000)), clock ? clock() : null, goal === 'listening' ? Math.max(0, .35 + .35 * window.makeSignal.noise(now / 170, 5)) : 0); host.step(one.live, s);
      const to = placeOf(o.form, o, W, H, dpr); host.show(one.live, s, { W, H, dpr, to, line: -1 }); // the line is drawn by the page (.herline), since light cannot be seen on paper
    }
    canvas.addEventListener('pointermove', e => { if (!sig) return; const b = canvas.getBoundingClientRect(), t = placeOf(o.form, o, W, H, dpr); sig.s.touch.x = ((e.clientX - b.left) * dpr - t[0]) / t[2]; sig.s.touch.y = ((e.clientY - b.top) * dpr - t[1]) / t[2]; sig.s.touch.on = 1; });
    canvas.addEventListener('pointerleave', () => { if (sig) sig.s.touch.on = 0; });
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(canvas);
    size(); await bring(); requestAnimationFrame(frame);
    const her = {
      live: true, state, options: o,
      form(f) { if (f === o.form) return Promise.resolve(); her.hush(); o.form = f; return bring(); },
      light(l) { if (l === o.light) return Promise.resolve(); const again = look(l) !== look(o.light); o.light = l; if (again) return bring(); if (sig) paint(sig.s); return Promise.resolve(); },
      /** Moves her: any of line, x, top, zoom, span. */ place(p) { Object.assign(o, p); rule.style.top = o.line * 100 + '%'; },
      hush() { if (from) try { from.stop(); } catch { } from = 0; clock = null; },
      /** Says one of her recorded lines (TRACKS): hello, about, ask, short, long. Sound only after a press of the person's. */
      async speak(key, { sound = false, word = null } = {}) {
        await script(ROOT + 'tracks.js'); const t = window.TRACKS[key]; if (!t || !sig) return; her.hush(); state('speaking'); let t0 = performance.now(), ac = null;
        if (sound) try { ac = her.ac = her.ac || new AudioContext(); await Promise.race([ac.resume(), wait(400)]); if (ac.state !== 'running') throw 0; /* no press came before: she speaks without sound */ const raw = atob(t.mp3), u = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) u[i] = raw.charCodeAt(i); const src = ac.createBufferSource(); src.buffer = await ac.decodeAudioData(u.buffer); src.connect(ac.destination); const a0 = ac.currentTime + .05; src.start(a0); from = src; clock = () => (ac.currentTime - a0) * 1000; } catch { ac = null; }
        if (!clock) clock = () => performance.now() - t0; const mine = clock; sig.say(t); const words = t.text.split(' '); let n = 0;
        while (clock === mine && mine() < t.ms + 400) { while (n < words.length && t.w[n] && mine() >= t.w[n][0] - 50) { word && word(n, words); n++; } await wait(40); }
        if (clock === mine) { clock = null; state('idle'); }
      },
      free() { dead = true; if (one) one.live.free(); }
    };
    return her;
  };

  // ---------- without the graphics card, and for small pictures: her film ----------
  const films = {}, { width: FW, height: FH, columns: FC, moments: FM } = { width: 288, height: 352, columns: 6, moments: 36 }, REST = 23;
  const filmOf = (f, l) => films[f + l] || (films[f + l] = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = ROOT + 'films/' + f + '-' + l + '.webp'; }));
  /** A small canvas with her in it, asleep; under the pointer or with the keyboard on it she opens her eyes. Her ground is clear, so the page shows through. */
  window.film = function (canvas, form, light, { hover = true, at = REST } = {}) {
    canvas.width = FW; canvas.height = FH; const g = canvas.getContext('2d'); let img = null, now = at, goal = at, run = 0, turn = 0;
    const draw = () => { if (!img) return; const m = Math.round(now); g.clearRect(0, 0, FW, FH); g.drawImage(img, m % FC * FW, Math.floor(m / FC) * FH, FW, FH, 0, 0, FW, FH); };
    const go = () => { if (run) return; const step = () => { const d = goal - now; if (Math.abs(d) < .5) { now = goal; run = 0; draw(); return; } now += Math.sign(d) * .42; draw(); run = requestAnimationFrame(step); }; run = requestAnimationFrame(step); };
    const me = { play() { goal = FM - 1; calm ? (now = goal, draw()) : go(); }, rest() { goal = REST; calm ? (now = goal, draw()) : go(); }, /** From nothing to asleep: she comes. */ come() { now = 0; goal = REST; go(); }, async show(f, l) { const mine = ++turn; try { const i = await filmOf(f, l); if (mine === turn) { img = i; draw(); canvas.dataset.ready = f + '-' + l; } } catch { canvas.dataset.ready = 'missing'; } } };
    if (hover) { const el = canvas.closest('a,button') || canvas; el.addEventListener('pointerenter', me.play); el.addEventListener('pointerleave', me.rest); el.addEventListener('focus', me.play); el.addEventListener('blur', me.rest); }
    me.show(form, light); return me;
  };
  /** The living one's stand-in where a browser cannot draw her: same calls, a film instead. */
  function still(canvas, o) {
    canvas.style.opacity = 1; const box = canvas.cloneNode(); canvas.replaceWith(box); box.style.objectFit = 'contain'; box.style.objectPosition = o.x * 100 + '% 100%'; const f = window.film(box, o.form, o.light, { hover: false, at: 35 }); const show = () => f.show(o.form, o.light); box.dataset.still = '1';
    return { live: false, options: o, state(k) { k === 'asleep' ? f.rest() : f.play(); }, form(x) { o.form = x; return show(); }, light(l) { o.light = l; return show(); }, place() { }, hush() { }, async speak() { }, free() { } };
  }
})();
