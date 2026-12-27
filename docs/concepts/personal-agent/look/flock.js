// She stands on the line of the cover, alive. Her code is not copied here: it comes from the study of the living Athenas,
// or from the app once it lives there. Without it, without WebGL2, or when less motion is wanted, the still picture stays.
'use strict';
(async () => {
  const canvas = document.getElementById('flock'), sky = canvas.parentElement, still = sky.querySelector('.still'), root = document.documentElement;
  const giveUp = () => { canvas.remove(); sky.classList.add('is-still'); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !document.createElement('canvas').getContext('webgl2')) return giveUp();
  const late = setTimeout(() => sky.classList.add('is-still'), 2500);
  const script = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('Missing file: ' + src)); }; document.head.append(s); });
  const STUDY = '../athenas/', APP = '../../../apps/desktop/public/athenas/';
  const COL = { night: ['#04060c', '#eff4ff', '#aac4ff', '#f3f7ff', '#ffbe7a'], dusk: ['#120b0b', '#fff5e8', '#a5e6dd', '#f2fffb', '#ffb858'], day: ['#f4f0e8', '#0b2227', '#0d5d64', '#052f35', '#a04f12'] };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  try {
    let from = STUDY;
    try { await script(from + 'kit.js'); } catch { from = APP; await script(from + 'kit.js'); }
    await script(from + 'signal.js'); await script(STUDY + 'host.js');
    const host = window.makeHost(canvas, { root: from }), her = await host.load('flock'), sig = window.makeSignal(11), s = sig.s;
    clearTimeout(late); sig.reset(sky.classList.contains('is-still') ? 1 : 0); sig.set({ wake: 1 });
    const light = () => { const l = root.dataset.light; ['bg', 'ink', 'cool', 'hot', 'you'].forEach((k, i) => { s.col[k] = rgb(COL[l][i]); }); for (const k of ['night', 'dusk', 'day']) s.light[k] = k === l ? 1 : 0; };
    light(); addEventListener('light', light);
    let seen = true, last = 0, slow = 0;
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; last = 0; }).observe(sky);
    const place = () => { const dpr = Math.min(2, devicePixelRatio || 1), a = canvas.getBoundingClientRect(), b = still.getBoundingClientRect(), W = Math.round(a.width * dpr), H = Math.round(a.height * dpr); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } const k = b.width / her.w; return { W, H, dpr, showLine: 0, to: [(b.left - a.left) * dpr, (b.top - a.top) * dpr, k * dpr] }; };
    addEventListener('pointermove', (e) => {
      const b = still.getBoundingClientRect(), k = b.width / her.w, x = (e.clientX - b.left) / k, y = (e.clientY - b.top) / k, lim = (v) => Math.max(-1, Math.min(1, v));
      sig.set({ turn: lim((x - 985) / 900) * 5, tilt: lim((370 - y) / 700) * 3 }); Object.assign(s.touch, { x, y, on: seen ? 1 : 0 });
    }, { passive: true });
    const frame = (now) => {
      requestAnimationFrame(frame); if (!seen || document.hidden) return;
      const dt = Math.min(.05, Math.max(.002, (now - last) / 1000 || 1 / 60)); if (last && now - last > 24) slow++; else slow = Math.max(0, slow - .5); last = now;
      if (slow > 70 && s.detail < 2) { s.detail++; slow = 0; }
      s.touch.on *= Math.exp(-dt * 1.5); sig.tick(dt); host.step(her.live, s); host.show(her.live, s, place());
      sky.classList.add('is-alive');
    };
    requestAnimationFrame(frame);
  } catch (e) { clearTimeout(late); console.info('The cover keeps the still picture. ' + e.message); giveUp(); }
})();
