// Direction C, "Say something": what its four pages share. One order holds everywhere: above her line is what is hers,
// on it stands what is being said, below it hangs what you can take. Your words are in the book face and in your colour.
(function () {
  'use strict';
  const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const keep = { get(k) { try { return localStorage.getItem('athena-c-' + k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem('athena-c-' + k) : localStorage.setItem('athena-c-' + k, v); } catch { } } };
  const HOME = 'eclipse', formNow = () => { const f = keep.get('form'); return window.FORMS && FORMS[f] ? f : HOME; };
  const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V6M6 11.5 12 5.5l6 6"/></svg>';

  /** Each of the eleven brings her own colours: hers, and the one she gives you. By day the light has the say. */
  function wear(form, light) { for (const s of document.querySelectorAll('.stage')) s.dataset.form = form; const t = light !== 'day' && window.FORMS && FORMS[form].tone; for (const k of ['cool', 'hot', 'you']) t ? root.style.setProperty('--' + k, t[k]) : root.style.removeProperty('--' + k); }

  /** Her in a room: she can be sent anywhere at any time, also before she is there. Lengths are in the room's own points. */
  function makeRoom(stage, first = {}) {
    const canvas = stage.querySelector('canvas[data-alive]'), rule = el('i', 'herline'); canvas.after(rule); rule.style.top = 0;
    const now = { line: 600, x: .5, top: 80, zoom: 1, ...first }; let to = { ...now }, from = null, t0 = 0, long = 0, her = null, mood = 'idle', later = 0;
    const put = () => { const H = stage.clientHeight || 1; rule.style.transform = `translateY(${now.line}px)`; if (her) her.place({ line: now.line / H, x: now.x, top: now.top, zoom: now.zoom }); };
    const step = t => { if (!from) return; const k = Math.min(1, (t - t0) / long), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; for (const n in to) now[n] = from[n] + (to[n] - from[n]) * e; put(); if (k < 1) requestAnimationFrame(step); else from = null; };
    const room = {
      stage, form: formNow(), get her() { return her; }, get mood() { return mood; },
      move(p, ms = 900) { to = { ...now, ...to, ...p }; if (calm || !ms) { from = null; Object.assign(now, to); put(); return; } const idle = !from; from = { ...now }; t0 = performance.now(); long = ms; if (idle) requestAnimationFrame(step); },
      state(k) { clearTimeout(later); mood = k; if (her) { her.hush(); her.state(k); } },
      /** She moves her mouth for a moment, without sound, and then listens (or whatever comes `then`). */
      talk(text, then = 'listening') { clearTimeout(later); mood = then; if (!her) return; if (calm) return void her.state(then); her.speak('ask'); later = setTimeout(() => room.state(then), Math.min(2200, 500 + text.length * 28)); },
      think(ms, then) { room.state('thinking'); later = setTimeout(then, calm ? 0 : ms); },
      wear(f) { room.form = f; wear(f, SITE.light); return her ? her.form(f) : Promise.resolve(); },
      put
    };
    SITE.on(({ light }) => { wear(room.form, light); if (her) her.light(light); });
    room.ready = window.alive(canvas, { form: room.form, light: SITE.light, line: now.line / (stage.clientHeight || 1), x: now.x, top: now.top, zoom: now.zoom, showLine: 0 }).then(h => { her = h; const lit = her.light(SITE.light), worn = her.form(room.form); her.state(mood); put(); return Promise.all([lit, worn]).then(() => her); });
    return room;
  }

  /** Press and hold, with finger, mouse or key. `on(share)` while it is held, `done()` when it is through, `off(share)` when it is let go. */
  function hold(b, { ms = 1100, on, done, off }) {
    let t0 = 0, share = 0, held = false, over = false;
    const step = t => { if (!held) return; share = Math.min(1, (t - t0) / ms); on(share); if (share < 1) requestAnimationFrame(step); else { held = false; over = true; done(); } };
    const start = e => { if (held || over || b.disabled) return; if (e.pointerId != null) try { b.setPointerCapture(e.pointerId); } catch { } held = true; share = 0; t0 = performance.now(); b.classList.add('held'); requestAnimationFrame(step); };
    const stop = () => { b.classList.remove('held'); if (!held) return; held = false; on(0); off && off(share); };
    b.addEventListener('pointerdown', e => { if (e.button === 0) start(e); }); for (const n of ['pointerup', 'pointercancel', 'blur']) b.addEventListener(n, stop);
    b.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) start(e); } }); b.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); stop(); } });
    b.addEventListener('contextmenu', e => e.preventDefault());
    return { again() { over = held = false; share = 0; on(0); } };
  }

  /** A pen's way over the paper; `sign(svg, share)` draws that much of it. */
  const PEN = '<svg class="pen" viewBox="0 0 300 70" aria-hidden="true"><path pathLength="1" d="M8 50C26 20 40 6 44 14c5 11-22 44-14 46 10 2 22-34 34-34 8 0-8 26 2 27 9 1 14-24 24-24 8 0-4 22 5 23 12 1 18-40 30-46 8-3 4 12-6 26-8 11-8 21 0 20 11-1 16-22 26-22 7 0-2 19 7 19 10 0 14-17 23-17 8 0 2 15 11 15 18 0 42-14 102-22"/></svg>';
  const sign = (box, share) => { const p = box.querySelector('.pen path'); p.style.strokeDasharray = `${share} 1`; p.style.opacity = share > 0 ? 1 : 0; };

  /** Leaves this page for another one of the direction. A sentence travels in the browser, since the frame drops what follows a #. */
  function go(href, said) { if (said != null) keep.set('said', said); const a = el('a'); a.href = href; document.body.append(a); a.click(); a.remove(); }

  function header(here) {
    const at = (h, t) => `<a href="${h}.html"${here === h ? ' aria-current="page"' : ''}>${t}</a>`;
    const h = el('header', 'top', `<a class="name" href="index.html"${here === 'index' ? ' aria-current="page"' : ''}><span class="mark"></span><b>Athena</b></a><nav aria-label="Pages">${at('athenas', '<span class="wide">Meet the eleven</span><span class="narrow">Athenas</span>')}${at('examples', 'Examples')}<a class="key" href="try.html"${here === 'try' ? ' aria-current="page"' : ''}>Ask for a key</a></nav>`);
    document.body.prepend(h); SITE.marks();
  }
  /** The last thing on every page is again a line to say something on. */
  function footer(here) {
    const f = el('footer', 'foot', `<form class="say"><label class="sr" for="last">Say something</label><input id="last" autocomplete="off" maxlength="160" placeholder="Say something else"><button type="submit" aria-label="Say it">${ARROW}</button></form>
      <div class="small"><p>She is free and open source, under Apache-2.0: <a href="https://github.com/xkazm04/athena-muse">github.com/xkazm04/athena-muse</a></p><p>What she knows about you is a folder on your computer.</p>${here === 'try' ? '' : '<p>In development, for invited people, on Windows 11 so far. The installer is not signed yet, so Windows will ask whether you trust it.</p>'}</div>`);
    document.body.append(f); f.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const v = f.querySelector('input').value.trim(); if (!v) return f.querySelector('input').focus(); if (window.sayHere) { f.querySelector('input').value = ''; window.sayHere(v); } else go('index.html', v); });
  }

  window.C = { el, esc, keep, calm, wear, makeRoom, hold, PEN, sign, go, header, footer, ARROW, formNow };
})();
