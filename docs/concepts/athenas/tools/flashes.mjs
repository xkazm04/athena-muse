// Does she flash? The rule for web pages (WCAG 2.3.1): never more than three flashes in a second over more than a quarter of any 10 degrees of sight.
// A flash is a pair of opposite changes of a tenth of full brightness or more, where the darker one is below 80 %.
// Saturated red has a rule of its own (WCAG 2.2, ISO 9241-391): there a flash is a pair of opposite changes of more than .2 in the colour plane (CIE 1976 u'v') with
// R/(R+G+B) >= .8 at one end, however bright. --red measures that instead: needed for every being with much red in it. Taken along u', the axis from white to red;
// a trace of room light (.004) is added to each colour, or the hue of almost black points would be noise.
//   node flashes.mjs <being> [<being> ...] [--light day] [--red] [--save]      PLAYWRIGHT_FROM=<package.json of a folder with Playwright>
// --save keeps the worst of every state in ../flashes.json, for tools/numbers.mjs.
// Measured at half size: 960 x 540, where 10 degrees are 170 x 128 points. Also prints how much of her light comes and goes faster than six times a second.
import { createRequire } from 'module';
import fs from 'fs';
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM || process.cwd() + '/')('playwright');
const args = process.argv.slice(2), sv = args.indexOf('--save'), save = sv >= 0 && !!args.splice(sv, 1), kept = {}, rd = args.indexOf('--red'), red = rd >= 0 && !!args.splice(rd, 1), i = args.indexOf('--light'), light = i >= 0 ? args.splice(i, 2)[1] : null, b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-background-timer-throttling'] });
for (const n of args) {
  const p = await b.newPage({ viewport: { width: 800, height: 600 } }); p.on('pageerror', e => console.log('ERROR', e.message)); await p.goto(new URL('../bench.html', import.meta.url).href + '#capture'); await p.waitForFunction('window.BENCH && BENCH.ready'); await p.evaluate(async ([n, l]) => { if (l) await BENCH.light(l); await BENCH.open(n); }, [n, light]);
  for (const [play, from, to] of [['wake', 0, 4.2], ['say:about', .5, 5], ['say:long', .5, 6.5], ['listen', .6, 5.6], ['think', .6, 5.6], ['sleep', 0, 3.4]]) {
    const r = await p.evaluate(([play, from, to, red]) => {
      const B = window.BENCH, gl = B.host.gl, W = 960, H = 540, bw = 170, bh = 128, N = W * H, v = B.view({ w: W, h: H }), px = new Uint8Array(N * 4), lin = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }
      const STEP = red ? .2 : .1, sat8 = new Uint8Array(N), extS = new Uint8Array(N); const ext = new Float32Array(N), dir = new Int8Array(N), frames = Math.round((to - from) * 60), hits = []; B.reset(play); B.forward(from); let worst = 0, when = 0, due = false; const mean = []; // per second of time: how many opposite changes each point made
      const ring = new Uint8Array(N * 0 + 1), count = new Uint16Array(N), log = Array.from({ length: 60 }, () => null);
      for (let f = 0; f < frames; f++) {
        B.forward(from + (f + 1) / 60); B.paint(v); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); const now = []; let sum = 0;
        for (let i = 0; i < N; i++) { let L = .2126 * lin[px[i * 4]] + .7152 * lin[px[i * 4 + 1]] + .0722 * lin[px[i * 4 + 2]], S = 0; sum += L;
          if (red) { const r = lin[px[i * 4]] + .004, g = lin[px[i * 4 + 1]] + .004, b = lin[px[i * 4 + 2]] + .004, X = .4124 * r + .3576 * g + .1805 * b, Y = .2126 * r + .7152 * g + .0722 * b, Z = .0193 * r + .1192 * g + .9505 * b; S = r / (r + g + b) >= .8 ? 1 : 0; L = 4 * X / (X + 15 * Y + 3 * Z); if (S) sat8[i] = 1; }
          if (!f) { ext[i] = L; extS[i] = S; continue; } const d = dir[i]; if (d >= 0 && L > ext[i]) { if (d === 0 && L - ext[i] < STEP) continue; ext[i] = L; extS[i] = S; dir[i] = 1; } else if (d <= 0 && L < ext[i]) { if (d === 0 && ext[i] - L < STEP) continue; ext[i] = L; extS[i] = S; dir[i] = -1; } else if (Math.abs(L - ext[i]) >= STEP && (red ? S || extS[i] : Math.min(L, ext[i]) < .8)) { dir[i] = L > ext[i] ? 1 : -1; ext[i] = L; extS[i] = S; now.push(i); count[i]++; } }
        mean.push(sum / N); const old = log[f % 60]; if (old) for (const i of old) count[i]--; log[f % 60] = now;
        if (now.length) due = true; if (due && f % 3 === 0) { due = false; const sat = new Uint32Array((W / 10) * (H / 10)); for (let i = 0; i < N; i++) if (count[i] > 6) sat[((i / W / 10) | 0) * (W / 10) + (((i % W) / 10) | 0)]++; for (let y = 0; y + 13 <= H / 10; y += 2) for (let x = 0; x + 17 <= W / 10; x += 2) { let s = 0; for (let j = 0; j < 13; j++) for (let k = 0; k < 17; k++) s += sat[(y + j) * (W / 10) + x + k]; const q = s / (bw * bh); if (q > worst) { worst = q; when = from + f / 60; } } }
      }
      // what of the mean light changes faster than six times a second: the light minus its own running mean over a sixth of a second
      let fast = 0; const m0 = mean.reduce((a, b) => a + b, 0) / mean.length; for (let i = 5; i < mean.length - 5; i++) { let s = 0; for (let k = -5; k <= 5; k++) s += mean[i + k]; fast += (mean[i] - s / 11) ** 2; } return { worst, when, fast: Math.sqrt(fast / Math.max(1, mean.length - 10)) / Math.max(m0, 1e-6), reds: sat8.reduce((a, b) => a + b, 0) / N };
    }, [play, from, to, red]); (kept[n] ||= {})[red ? play + ' red' : play] = +(r.worst * 100).toFixed(1); console.log(n.padEnd(10), play.padEnd(10), red ? 'RED (saturated somewhere on ' + (r.reds * 100).toFixed(1) + ' % of the window)' : '', 'more than three flashes a second on', (r.worst * 100).toFixed(1).padStart(5) + ' % of 10 degrees', r.worst > .25 ? '  TOO MUCH' : r.worst > .1 ? '  a lot' : '  fine', r.worst ? 'at ' + r.when.toFixed(1) + ' s' : '', ' trembling light', (r.fast * 100).toFixed(1) + ' %');
  } await p.close();
}
if (save) { const f = new URL('../flashes.json', import.meta.url), all = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}; for (const n in kept) { const o = (all[n] ||= {}), l = light || 'night'; o[l] = { ...o[l], ...kept[n] }; } fs.writeFileSync(f, JSON.stringify(all, null, 1)); }
await b.close();
