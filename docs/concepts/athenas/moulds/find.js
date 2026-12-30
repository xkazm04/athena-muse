// Takes a picture apart, once, in the browser: where are her eyes, her mouth, her chin, and what is she and what is ground?
// It needs no model. It compares two pictures of the same being: `look`, the chosen one, and `other`, the same picture in which only two things
// were changed: the eyes are closed and the mouth is open. What differs is what moves. Without `other` a person touches six places instead.
// Pictures are { w, h, data } with four bytes a point. Everything here is a rule for all pictures; no number belongs to one of them.
(function () {
  'use strict';
  const M = window.MOULD = window.MOULD || {}, { min, max, abs, round, hypot, sqrt, exp } = Math;
  const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, x) => a + (b - a) * x, smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const median = a => { const b = Float32Array.from(a).sort(); return b.length ? b[b.length >> 1] : 0; }, part = (a, q) => { const b = Float32Array.from(a).sort(); return b.length ? b[min(b.length - 1, b.length * q | 0)] : 0; };

  /** One picture smaller by a whole number, as three planes of 0..1 and its brightness. */
  function shrink(P, n) {
    const w = P.w / n | 0, h = P.h / n | 0, r = new Float32Array(w * h), g = new Float32Array(w * h), b = new Float32Array(w * h), l = new Float32Array(w * h), k = 1 / (n * n * 255);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let R = 0, G = 0, B = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = ((y * n + j) * P.w + x * n + i) * 4; R += P.data[o]; G += P.data[o + 1]; B += P.data[o + 2]; } const i = y * w + x; r[i] = R * k; g[i] = G * k; b[i] = B * k; l[i] = (R * .3 + G * .59 + B * .11) * k; }
    return { w, h, r, g, b, l, n };
  }
  /** Three box blurs, close to a round one. */
  function blur(a, w, h, r, times = 3) {
    r = max(1, round(r)); let s = Float32Array.from(a), t = new Float32Array(a.length); const k = 1 / (2 * r + 1);
    for (let q = 0; q < times; q++) {
      for (let y = 0; y < h; y++) { const o = y * w; let v = s[o] * (r + 1); for (let i = 0; i < r; i++) v += s[o + min(i, w - 1)]; for (let x = 0; x < w; x++) { v += s[o + min(x + r, w - 1)] - (x > 0 ? s[o + max(x - r - 1, 0)] : s[o]); t[o + x] = v * k; } }
      for (let x = 0; x < w; x++) { let v = t[x] * (r + 1); for (let i = 0; i < r; i++) v += t[min(i, h - 1) * w + x]; for (let y = 0; y < h; y++) { v += t[min(y + r, h - 1) * w + x] - (y > 0 ? t[max(y - r - 1, 0) * w + x] : t[x]); s[y * w + x] = v * k; } }
    } return s;
  }
  /** Connected places where f(i) holds: [{ n, sum, x0, y0, x1, y1, cx, cy, id }], and which point belongs to which. */
  function blobs(w, h, f, weight) {
    const id = new Int32Array(w * h), out = [], st = [];
    for (let i = 0; i < id.length; i++) { if (id[i] || !f(i)) continue; const c = { id: out.length + 1, n: 0, sum: 0, x0: w, y0: h, x1: 0, y1: 0, cx: 0, cy: 0 }; out.push(c); id[i] = c.id; st.push(i); while (st.length) { const j = st.pop(), x = j % w, y = j / w | 0, v = weight ? weight[j] : 1; c.n++; c.sum += v; c.cx += x * v; c.cy += y * v; c.x0 = min(c.x0, x); c.x1 = max(c.x1, x); c.y0 = min(c.y0, y); c.y1 = max(c.y1, y); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b, q = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && !id[q] && f(q)) { id[q] = c.id; st.push(q); } } } c.cx /= c.sum; c.cy /= c.sum; }
    return { id, list: out };
  }
  /** The best way from left to right through a field of costs: a smooth line y(x), one value for each column x0..x1. */
  function path(cost, w, x0, x1, y0, y1, stiff) {
    const n = x1 - x0 + 1, m = y1 - y0 + 1, c = new Float32Array(n * m), from = new Int8Array(n * m), out = new Float32Array(n);
    for (let x = 0; x < n; x++) for (let y = 0; y < m; y++) { let best = x ? 1e9 : 0, f = 0; if (x) for (let d = -2; d <= 2; d++) { const q = y + d; if (q < 0 || q >= m) continue; const v = c[(x - 1) * m + q] + stiff * d * d; if (v < best) { best = v; f = d; } } c[x * m + y] = best + cost((y0 + y) * w + x0 + x, x0 + x, y0 + y); from[x * m + y] = f; }
    let y = 0, b = 1e9; for (let q = 0; q < m; q++) if (c[(n - 1) * m + q] < b) { b = c[(n - 1) * m + q]; y = q; } for (let x = n - 1; x >= 0; x--) { out[x] = y0 + y; y += from[x * m + y]; } return out;
  }
  /** Nine heights at equal steps between two corners, out of a line with one value for each column. */
  function nine(line, x0, a, b) { const o = []; for (let i = 0; i < 9; i++) { const c = mix(a, b, i / 8), r = max(1, (b - a) / 20); let s = 0, n = 0; for (let x = Math.floor(c - r); x <= c + r; x++) { const v = line[clamp(x - x0, 0, line.length - 1)]; if (v !== undefined && isFinite(v)) { s += v; n++; } } o.push(n ? s / n : NaN); } return o; }

  /** Nine heights without their small jumps; the ends stay. */
  const calm = (v, times = 1) => { let o = v.slice(); for (let q = 0; q < times; q++) o = o.map((x, i) => i && i < 8 ? (o[i - 1] + 2 * x + o[i + 1]) / 4 : x); return o; };

  /** Is `other` the same picture? How alike the places are that nobody asked to change: 1 = the same. */
  function alike(a, b) { const s = 24, c = []; for (let y = 0; y + s <= a.h; y += s) for (let x = 0; x + s <= a.w; x += s) { let A = 0, B = 0, AA = 0, BB = 0, AB = 0; for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const o = (y + j) * a.w + x + i, p = a.l[o], q = b.l[o]; A += p; B += q; AA += p * p; BB += q * q; AB += p * q; } const n = s * s, va = AA / n - (A / n) ** 2, vb = BB / n - (B / n) ** 2; if (va > 2e-4) c.push((AB / n - A * B / n / n) / sqrt(va * vb + 1e-9)); } return median(c); }

  /** Eyes and mouth out of the two pictures. */
  function moving(a, b) {
    const { w, h } = a, N = w * h, d = new Float32Array(N), dark = new Float32Array(N);
    for (let i = 0; i < N; i++) { d[i] = abs(a.r[i] - b.r[i]) + abs(a.g[i] - b.g[i]) + abs(a.b[i] - b.b[i]); dark[i] = max(0, a.l[i] - b.l[i]) * smooth(.34, .16, b.l[i]); }
    const D = blur(d, w, h, w / 170), K = blur(dark, w, h, w / 200), quiet = median(D.filter((_, i) => i % 7 === 0)), loud = part(D.filter((_, i) => i % 7 === 0), .995), line = quiet + (loud - quiet) * .34;
    // the mouth is what has become dark, below where something else has changed too
    const kl = max(.05, max(...sample(K, 5)) * .45), cav = blobs(w, h, i => K[i] > kl, K).list.sort((p, q) => q.sum - p.sum);
    const change = blobs(w, h, i => D[i] > line, D);
    return { d, D, K, quiet, line, kl, cav, change };
  }
  const sample = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a[i]); return [o.reduce((x, y) => max(x, y), 0)]; };

  /** Both irises: for each eye the circle whose rim, left and right, differs most from what lies just outside. Both have the same size: that is what tells an iris from a pupil and from a lid. In half points. */
  function irises(a, boxes) {
    const { w, h } = a, C = ['r', 'g', 'b'].map(k => blur(a[k], w, h, 1, 1)), cos = [], sin = []; for (const s of [0, Math.PI]) for (let q = -4; q <= 4; q++) { cos.push(Math.cos(s + q * .16)); sin.push(Math.sin(s + q * .16)); }
    const at = (X, Y) => clamp(round(Y), 0, h - 1) * w + clamp(round(X), 0, w - 1), n = cos.length, half = n / 2, H = max(...boxes.map(b => b.y1 - b.y0)), side = new Float32Array(6); let best = { v: -1 };
    for (let R = max(3, H * .16); R <= H * .5; R += max(.5, H * .02)) { const e = max(1.5, R * .14), found = boxes.map(box => { const W = box.x1 - box.x0, Hb = box.y1 - box.y0; let top = { v: -1, x: box.cx, y: box.cy, r: R }; for (let y = box.y0 + Hb * .3; y <= box.y0 + Hb * .72; y++) for (let x = box.x0 + W * .2; x <= box.x0 + W * .8; x++) {
      side.fill(0); for (let q = 0; q < n; q++) { const o = at(x + cos[q] * (R + e), y + sin[q] * (R + e)), i = at(x + cos[q] * (R - e), y + sin[q] * (R - e)), k = q < half ? 0 : 3; for (let j = 0; j < 3; j++) side[k + j] += C[j][o] - C[j][i]; }
      const l = hypot(side[0], side[1], side[2]), r = hypot(side[3], side[4], side[5]), both = hypot(side[0] + side[3], side[1] + side[4], side[2] + side[5]), v = (both + min(l, r)) / n * (1 - .4 * abs(x - box.cx) / W) * R ** .4; if (v > top.v) top = { v, x, y, r: R }; } return top; }), v = found.reduce((s, f) => s + sqrt(max(0, f.v)), 0); if (v > best.v) best = { v, found }; }
    return best.found;
  }
  /** One eye out of the place that changed. Everything in points of the picture. */
  function eye(a, b, m, c, I) {
    const { w } = a, n = a.n, col = [], top = [], bot = []; for (let x = c.x0; x <= c.x1; x++) { let t = NaN, u = NaN; for (let y = c.y0; y <= c.y1; y++) if (m.change.id[y * w + x] === c.id) { if (!(t >= 0)) t = y; u = y; } col.push(x); top.push(t); bot.push(u); }
    const H = c.y1 - c.y0, W = c.x1 - c.x0, x0 = c.x0 + W * .04, x1 = c.x1 - W * .04, soft = blur(b.l, w, a.h, 1, 1);
    // where the lashes lie when it is closed: the darkest smooth line in the lower part of the other picture
    const y0 = round(c.y0 + H * .3), y1 = round(c.y1 + H * .16), shut = path((i, x, y) => soft[i] + .10 * abs((y - y0) / (y1 - y0) - .62), w, c.x0, c.x1, y0, y1, .02), up = nine(top, c.x0, x0, x1), lo = nine(bot, c.x0, x0, x1), cl = nine(shut, c.x0, x0, x1);
    // and the rim of the upper lid while it is open: the darkest smooth line of the chosen picture above the iris
    const clear = blur(a.l, w, a.h, 1, 1), t0 = c.y0, t1 = max(t0 + 4, round(I.y - I.r * .3)), lash = nine(path((i, x, y) => { const q = top[x - c.x0]; return clear[i] + (y < q ? .4 : 0) + max(0, y - shut[x - c.x0] + 2) * .2; }, w, c.x0, c.x1, t0, t1, .03), c.x0, x0, x1), p = v => v.map(q => q * n);
    return { x: [x0 * n, x1 * n], crease: p(up), low: p(lo), rim: p(lash.map((v, i) => min(v, cl[i] - 1))), shut: p(cl), iris: [I.x * n, I.y * n, I.r * n], sure: I.v };
  }
  /** The mouth out of the place that became dark, and how far her jaw goes down with it. */
  function mouth(a, b, m, c) {
    const { w, h } = a, n = a.n, soft = blur(b.l, w, h, 1, 1), S = blur(a.l, w, h, 1, 1); let deep = 1; for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) deep = min(deep, soft[y * w + x]); const lim = i => soft[i] < deep + .5 * max(.08, S[i] - deep);
    // the opening, column by column, from its middle outwards
    const X0 = max(0, c.x0 - 12), X1 = min(w - 1, c.x1 + 12), top = [], bot = []; let my = round(c.cy); for (let x = X0; x <= X1; x++) { let y = my, t = NaN, u = NaN; for (let q = 0; q <= (c.y1 - c.y0) / 2 && !lim(y * w + x); q++) { y = my + (q & 1 ? -1 : 1) * (q >> 1); } if (lim(y * w + x)) { t = u = y; while (t > 1 && lim((t - 1) * w + x)) t--; while (u < h - 2 && lim((u + 1) * w + x)) u++; if (u - t > (c.y1 - c.y0) * 2) t = u = NaN; } top.push(t); bot.push(u); }
    let x0 = c.x0, x1 = c.x1; while (x0 < c.cx && !(bot[x0 - X0] - top[x0 - X0] > 1)) x0++; while (x1 > c.cx && !(bot[x1 - X0] - top[x1 - X0] > 1)) x1--; const T = calm(nine(top, X0, x0, x1)), U = calm(nine(bot, X0, x0, x1), 2), H = max(...U.map((v, i) => (v - T[i]) || 0)), W = x1 - x0;
    // the closed line in the chosen picture: dark, smooth, near the upper edge of the opening
    const e = round(W * .12), L = max(0, x0 - e), R = min(w - 1, x1 + e), mid = T.reduce((p, q) => p + (q || 0), 0) / T.filter(v => v > 0).length, yy0 = round(mid - H * .35 - 2), yy1 = round(mid + H * .55 + 2), line = path((i, x, y) => S[i] + .05 * abs(y - mid) / H, w, L, R, yy0, yy1, .03), seam = nine(line, L, L, R);
    // how far each height under the lips has sunk: the best smooth way through all shifts, the same for five strips side by side
    const y0 = round(U[4]), xs = [-.3, -.15, 0, .15, .3].map(v => round((x0 + x1) / 2 + v * W)), s4 = round(line[line.length >> 1]), end = min(h - 2, round(s4 + max(H * 3.2, W * 1.9))), dm = round(H * 1.25), A3 = ['r', 'g', 'b'].map(k => blur(a[k], w, h, 2, 1)), B3 = ['r', 'g', 'b'].map(k => blur(b[k], w, h, 2, 1));
    const fall = path((_, y, d) => { let v = 0; if (y + d >= h) return 9; for (const x of xs) for (let k = 0; k < 3; k++) v += abs(A3[k][y * w + x] - B3[k][(y + d) * w + x]); return v / 15 + (y > end - 4 ? d * .05 : 0) + (y < s4 + 3 ? abs(d - (y0 - s4)) * .05 : 0); }, w, s4 + 2, end, 0, dm, .012);
    const f = []; for (let i = 0; i < 9; i++) { const q = i / 8 * (fall.length - 1), l = max(0, round(q - 3)), r = min(fall.length - 1, round(q + 3)); f.push(median(fall.slice(l, r + 1)) * n); }
    return { x: [L * n, R * n], seam: seam.map(v => v * n), open: [x0 * n, x1 * n], top: T.map(v => v * n), bottom: U.map(v => v * n), fall: f, end: end * n, height: H * n };
  }

  /** What is she, what is ground? One value for each point, 0..255. A plain ground is seen by its colour; on a busy one there is only a soft oval, or the outline a person has drawn. */
  function matte(A, at, outline) {
    const { w, h, data: d } = A, N = w * h, out = new Uint8Array(N), R = [], G = [], B = [], take = (x, y) => { const o = (y * w + x) * 4; R.push(d[o] / 255); G.push(d[o + 1] / 255); B.push(d[o + 2] / 255); }, e = max(4, w * .02 | 0);
    for (let y = 0; y < e; y += 2) for (let x = 0; x < w; x += 3) take(x, y); for (let y = 0; y < h * .4; y += 3) for (let x = 0; x < e; x += 2) { take(x, y); take(w - 1 - x, y); }
    const g = [median(R), median(G), median(B)], far = R.map((r, i) => abs(r - g[0]) + abs(G[i] - g[1]) + abs(B[i] - g[2])), rough = part(far, .92), plain = rough < .16;
    if (plain && !outline) {
      const night = g[0] + g[1] + g[2] < .6 ? .12 : 1 /* on a dark ground whatever is darker still is ground too */, away = (v, q) => v > q ? v - q : (q - v) * night, t0 = max(.045, rough * 1.25), t1 = t0 + .16, dist = new Float32Array(N), seen = new Uint8Array(N), st = []; for (let i = 0; i < N; i++) dist[i] = away(d[i * 4] / 255, g[0]) + away(d[i * 4 + 1] / 255, g[1]) + away(d[i * 4 + 2] / 255, g[2]);
      const go = (i, d0) => { if (!seen[i] && (dist[i] < t0 || (dist[i] < t0 + .1 && dist[i] - d0 < .018)) /* a ground may grow lighter towards her, but only softly */) { seen[i] = 1; st.push(i); } }; for (let x = 0; x < w; x++) go(x, 0); for (let y = 0; y < h * .8; y++) { go(y * w, 0); go(y * w + w - 1, 0); } while (st.length) { const i = st.pop(), x = i % w, q = dist[i]; if (x) go(i - 1, q); if (x < w - 1) go(i + 1, q); if (i >= w) go(i - w, q); if (i < N - w) go(i + w, q); }
      // her rim is a little clear: what is close to the ground and close to its colour belongs to both
      const near = blur(Float32Array.from(seen), w, h, 1, 2); for (let i = 0; i < N; i++) out[i] = seen[i] ? 0 : near[i] > .02 ? round(255 * smooth(t0, t1 + .06, dist[i])) : 255;
    } else if (outline) {
      const soft = w * .05; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let ins = false, q = 1e9; for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) { const [ax, ay] = outline[j], [bx, by] = outline[i]; if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) ins = !ins; const vx = bx - ax, vy = by - ay, t = clamp(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy + 1e-6)); q = min(q, (x - ax - vx * t) ** 2 + (y - ay - vy * t) ** 2); } out[y * w + x] = round(255 * smooth(-soft * .4, soft * .6, (ins ? 1 : -1) * sqrt(q))); }
    } else {
      const L = at.chin[1] - at.line, cx = at.middle, cy = at.line + L * .45; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = round(255 * smooth(1, .66, hypot((x - cx) / (L * 1.35), (y - cy) / (L * (y < cy ? 1.5 : 1.75))))); }
    return { alpha: out, plain, ground: g, rough };
  }

  /** The whole work. A: `look`, B: `other` or null, hand: what a person touched, all in points of the picture: { eyes: [[x, y], [x, y]], corners: [[x, y], [x, y]], chin, heart, outline: [[x, y], ...] } */
  function find(A, B, hand = {}) {
    const n = max(1, round(A.w / 512)), a = shrink(A, n), notes = [], lineAt = (l, r, up) => Array.from({ length: 9 }, (_, i) => { const u = i / 4 - 1; return mix(l[1], r[1], i / 8) - up * (1 - abs(u) ** 2.2); }); let eyes = null, mouth_ = null, touched = 0;
    if (B) {
      if (B.w !== A.w || B.h !== A.h) throw new Error('The second picture has another size than the first.');
      const b = shrink(B, n), same = alike(a, b); if (same < .8) throw new Error('The second picture is not the first one with closed eyes and an open mouth: too much else has changed.');
      const m = moving(a, b), c = m.cav.find(q => q.x1 - q.x0 > a.w * .03 && q.cy > a.h * .2); if (c && !hand.corners) {
        mouth_ = mouth(a, b, m, c); const seen = m.change.list.filter(q => q.y1 < c.y0 - a.h * .01 && q.x1 - q.x0 > a.w * .025 && q.y1 - q.y0 > a.h * .008).sort((p, q) => q.sum - p.sum), p = seen[0], q = p && seen.find(q => q !== p && abs(q.cx - p.cx) > (p.x1 - p.x0) * .7 && abs(q.cy - p.cy) < abs(q.cx - p.cx) * .5 && q.sum > p.sum * .12);
        if (p && q) { const two = [p, q].sort((x, y) => x.cx - y.cx), I = irises(a, two); eyes = two.map((c, i) => eye(a, b, m, c, I[i])); if (hand.eyes) { eyes.forEach((e, i) => { e.iris[0] = hand.eyes[i][0]; e.iris[1] = hand.eyes[i][1]; }); touched += 2; } }
        var changed = m, spot = [c, ...(p && q ? [p, q] : [])];
      }
      if (!eyes || !mouth_) notes.push('The second picture does not show where eyes and mouth are.');
    }
    if (!eyes) { if (!hand.eyes) throw new Error('Touch both her eyes.'); touched += 2; const D = hypot(hand.eyes[1][0] - hand.eyes[0][0], hand.eyes[1][1] - hand.eyes[0][1]), box = hand.eyes.map(([x, y]) => ({ x0: round((x - D * .2) / n), x1: round((x + D * .2) / n), y0: round((y - D * .13) / n), y1: round((y + D * .13) / n), cx: x / n, cy: y / n })), I = irises(a, box); eyes = hand.eyes.map(([x, y], i) => { const r = I[i].r * n, W = r * 2.1, l = [x - W, y + r * .15], q = [x + W, y + r * .15]; return { x: [x - W, x + W], crease: lineAt(l, q, r * 1.5), rim: lineAt(l, q, r * .85), shut: lineAt(l, q, -r * .75), iris: [mix(x, I[i].x * n, .5), mix(y, I[i].y * n, .5), r] }; }); }
    if (!mouth_) { if (!hand.corners) throw new Error('Touch both corners of her mouth.'); touched += 2; const [l, r] = hand.corners, W = r[0] - l[0], S = blur(a.l, a.w, a.h, 1, 1), x0 = round(l[0] / n), x1 = round(r[0] / n), y0 = round((min(l[1], r[1]) - W * .14) / n), y1 = round((max(l[1], r[1]) + W * .14) / n), s = nine(path((i, x, y) => S[i] + .25 * abs(y - mix(l[1], r[1], (x - x0) / max(1, x1 - x0)) / n) / (W / n), a.w, x0, x1, y0, y1, .03), x0, x0, x1).map(v => v * n), o = [l[0] + W * .1, r[0] - W * .1]; mouth_ = { x: [l[0], r[0]], seam: s, open: o, top: s.map(v => v - W * .02), bottom: s.map((v, i) => v + W * .42 * sqrt(max(0, 1 - (i / 4 - 1) ** 2))), fall: null, end: 0, height: W * .42 }; }
    const line = (eyes[0].iris[1] + eyes[1].iris[1]) / 2, seam = mouth_.seam[4], F = mouth_.fall; let chin; if (hand.chin) { chin = hand.chin.slice(); touched++; } else if (F) { const top = max(...F); let i = 8; while (i && F[i] < top * .75) i--; chin = [(mouth_.x[0] + mouth_.x[1]) / 2, mix(seam, mouth_.end, i / 8)]; } else throw new Error('Touch her chin.');
    if (!F) { mouth_.end = chin[1] + (chin[1] - seam) * .9; const k = (chin[1] - seam) / (mouth_.end - seam); mouth_.fall = Array.from({ length: 9 }, (_, i) => mouth_.height * mix(1, .8, clamp(i / 8 / k)) * smooth(1, k, i / 8)); }
    const L = chin[1] - line, ex = (eyes[0].iris[0] + eyes[1].iris[0]) / 2, mx = (mouth_.x[0] + mouth_.x[1]) / 2, middle = mix(ex, mx, .5), at = { chin, line, middle }, G = matte(A, at, hand.outline); if (hand.outline) touched += hand.outline.length; if (!G.plain && !hand.outline) notes.push('The ground is busy: she is cut out with a soft oval. Eight touches around her head and shoulders do it better.');
    // where the light lives: a thing that glows in the middle of her chest, if there is one, else the hollow of her throat
    let heart = hand.heart; if (heart) touched++; else { const g = new Float32Array(a.w * a.h); for (let i = 0; i < g.length; i++) { const hi = max(a.r[i], a.g[i], a.b[i]), lo = min(a.r[i], a.g[i], a.b[i]); g[i] = hi * (hi - lo); } const s = blur(g, a.w, a.h, L / n * .035, 2), t = blur(g, a.w, a.h, L / n * .2, 2); let best = -1, hx = chin[0], hy = min(a.h * n * .9, chin[1] + L * .62); for (let y = round((chin[1] + L * .25) / n); y < min(a.h - 2, (chin[1] + L * 1.25) / n); y++) for (let x = round((chin[0] - L * .22) / n); x < (chin[0] + L * .22) / n; x++) { const i = y * a.w + x, v = s[i] - t[i]; if (v > best) { best = v; if (G.plain && v > .16) { hx = x * n; hy = y * n; } } } heart = [hx, hy]; }
    let top = line - L * .85, cx = middle; { let y = 0; while (y < top && G.alpha[round(y) * A.w + round(cx)] < 128) y++; top = max(top, y); } const crown = [cx, top], places = { eyes: eyes.map(({ x, crease, rim, shut, iris }) => ({ x, crease, rim, shut, iris })), mouth: mouth_, chin, crown, heart };
    // of the second picture only what moves is kept
    let zone = null; if (B && eyes && spot && spot.length === 3) { const q = new Float32Array(a.w * a.h), ids = new Set(spot.slice(1).map(c => c.id)); for (let i = 0; i < q.length; i++) q[i] = ids.has(changed.change.id[i]) ? 1 : 0; const c = spot[0]; for (let y = 0; y < a.h; y++) for (let x = c.x0 - 6; x <= c.x1 + 6; x++) if (y > c.y0 - (c.y1 - c.y0) * .4 && y < c.y1 + (c.y1 - c.y0) * .7) q[y * a.w + clamp(x, 0, a.w - 1)] = 1; const s = blur(q, a.w, a.h, L / n * .02, 2); zone = new Uint8Array(A.w * A.h); for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) zone[y * A.w + x] = round(255 * smooth(.12, .6, s[min(a.h - 1, y / n | 0) * a.w + min(a.w - 1, x / n | 0)])); }
    return { places, alpha: G.alpha, ground: G.ground, plain: G.plain, zone, notes, touched };
  }
  M.find = find;
  Object.assign(M, { tools: { clamp, mix, smooth, median, part, shrink, blur, blobs, path, nine, alike, moving } });
})();
