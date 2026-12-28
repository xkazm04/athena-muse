// The engraver's pen. athenaPen(canvas, scene, day, [W, H]): scene is a function (p) => { ... } that draws in a field of 640 by 230, the ground line of the page at y = 230.
// The same lines print light on night and blue-black on paper; a scene never names a colour, only p.ink, p.mid, p.light, p.gold, p.lamp, p.wall, p.ground.
// A plain script: it sets `globalThis.athenaPen`, which the bridge takes away again. W, H: the size it is drawn at, in pixels of the page.
(function (g) {
"use strict";
g.athenaPen = function draw(canvas, scene, day, [W, H], w = 640, h = 230) {
  const [ink, mid, light, gold, lamp, ground, wall] = day ? ["#66898d", "#1b555f", "#002e37", "#b3560d", "#833a06", "#f4f0e8", "#e5e6db"] : ["#36568c", "#82aeeb", "#edf6ff", "#ffb76d", "#fff3d3", "#03050b", "#091024"];
  const pen = canvas.getContext("2d"), dpr = Math.max(2, devicePixelRatio), scale = Math.min(W / w, H / h);
  if (!scale) return;
  canvas.width = W * dpr; canvas.height = H * dpr;
  pen.scale(dpr, dpr); pen.translate((W - w * scale) / 2, H - h * scale); pen.scale(scale, scale); pen.lineCap = pen.lineJoin = "round";
  let seed = 12713;
  const r = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const path = (points, c = mid, t = 0.8, a = 1, fill = "") => { pen.beginPath(); for (const [x, y] of points) pen.lineTo(x, y); pen.globalAlpha = a; if (fill) { pen.closePath(); pen.fillStyle = fill; pen.fill(); } if (t) { pen.strokeStyle = c; pen.lineWidth = t; pen.stroke(); } };
  const line = (x, y, x1, y1, c, t, a) => path([[x, y], [x1, y1]], c, t, a);
  const oval = (x, y, u, v, c = mid, t = 1, a = 1, fill = "", turn = 0) => { pen.beginPath(); pen.ellipse(x, y, u, v, turn, 0, Math.PI * 2); pen.globalAlpha = a; if (fill) { pen.fillStyle = fill; pen.fill(); } if (t) { pen.strokeStyle = c; pen.lineWidth = t; pen.stroke(); } };
  const box = (x, y, u, v, c = mid, t = 0.8, a = 1, fill = "") => path([[x, y], [x + u, y], [x + u, y + v], [x, y + v], [x, y]], c, t, a, fill);
  const halo = (x, y, u, v, c, a) => { pen.save(); pen.translate(x, y); pen.scale(u, v); const g = pen.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, c); g.addColorStop(1, `${c}00`); pen.fillStyle = g; pen.globalAlpha = day ? a * 0.36 : a; pen.fillRect(-1, -1, 2, 2); pen.restore(); };
  const at = (x, y, s, fn, slant = 0) => { pen.save(); pen.transform(s, s * slant, 0, Math.abs(s), x, y); fn(); pen.restore(); };
  // a body: its contour is covered, then filled with strokes cut off at the contour. soft: a rounded contour (people, cloth, animals); lean: how much a stroke falls from left to right; from/to: how strong the strokes are at the left and at the right edge, which is where the light comes from
  const body = (points, { c = mid, step = 2, soft = false, lean = 0, from = 0.85, to = 0.5, edge = 1.1, upright = false, fill = wall } = {}) => {
    pen.save(); pen.beginPath();
    if (soft) { const last = points.at(-1), first = points[0]; pen.moveTo((last[0] + first[0]) / 2, (last[1] + first[1]) / 2); points.forEach(([x, y], i) => { const n = points[(i + 1) % points.length]; pen.quadraticCurveTo(x, y, (x + n[0]) / 2, (y + n[1]) / 2); }); }
    else for (const [x, y] of points) pen.lineTo(x, y);
    pen.closePath(); pen.globalAlpha = 1; pen.fillStyle = fill; pen.fill(); if (edge) { pen.strokeStyle = c; pen.lineWidth = edge; pen.stroke(); } pen.clip();
    const xs = points.map((q) => q[0]), ys = points.map((q) => q[1]), L = Math.min(...xs), R = Math.max(...xs), T = Math.min(...ys), B = Math.max(...ys), n = 6;
    if (upright) for (let x = L; x < R; x += step) { const a = from + ((to - from) * (x - L)) / (R - L || 1); line(x, T, x + (soft ? Math.sin(x / 7) : 0), B, c, 0.45 + r() * 0.7, Math.max(0.08, a - 0.15 + r() * 0.3)); }
    else for (let y = T - Math.abs(lean); y < B + Math.abs(lean); y += step) for (let i = 0; i < n; i++) { const a = from + ((to - from) * i) / (n - 1), x0 = L + ((R - L) * i) / n, x1 = L + ((R - L) * (i + 1)) / n, bend = soft ? 1.6 * Math.sin(y / 8) : 0; line(x0, y + (lean * i) / n + bend * Math.sin((i / n) * 3.1), x1, y + (lean * (i + 1)) / n + bend * Math.sin(((i + 1) / n) * 3.1), c, 0.45 + r() * 0.75, Math.max(0.08, a - 0.14 + r() * 0.28)); }
    pen.restore();
  };
  const bird = (x, y, s, a = 1) => at(x, y, s, () => path([[-13, -6], [-8, -5], [-3, -4], [0, -1], [6, -4], [15, -4], [7, -2], [2, 1], [1, 3], [-1, 1], [-5, 1], [-3, -0.6]], light, 0.2, a, light));
  const tree = (x, y, height, a = 0.8, lean = 0, leaves = 0) => {
    const tips = [];
    const twig = (x, y, l, theta, d) => {
      const vx = Math.sin(theta), vy = -Math.cos(theta); let ox = x, oy = y;
      for (let j = 1; j <= 3; j++) {
        x += (vx * l) / 3 + (r() - 0.5) * l * 0.18; y += (vy * l) / 3 + (r() - 0.5) * l * 0.12;
        const t = Math.max(0.36, (d * d * height) / 2200); line(ox, oy, x, y, d > 3 ? mid : r() < 0.25 ? light : mid, t, a * (0.36 + r() * 0.64));
        if (d > 4) line(ox - t * 0.5, oy, x - t * 0.5, y, light, 0.57, a * 0.82);
        ox = x; oy = y; if (d > 1 && j === 2 && r() < 0.63) twig(x, y, l * (0.4 + r() * 0.28), theta + (r() > 0.5 ? 1 : -1) * (0.46 + r() * 0.59), d - 2);
      }
      if (d > 0) { twig(x, y, l * (0.65 + r() * 0.24), theta + (r() - 0.56) * 0.55, d - 1); twig(x, y, l * (0.58 + r() * 0.23), theta + (r() < 0.5 ? 1 : -1) * (0.24 + r() * 0.8), d - 1); } else tips.push([x, y]);
    };
    twig(x, y, height * 0.245, lean, 8);
    for (const [u, v] of tips) if (r() < leaves) for (let i = 0; i < 3; i++) { const k = u + (r() - 0.5) * 7, m = v + (r() - 0.5) * 6; line(k, m, k + 1.5 + r() * 2.5, m - 0.6, r() > 0.7 ? light : mid, 0.7, a * (0.3 + r() * 0.6)); }
  };
  const grass = (x, y, spread, n, tall) => { for (let i = 0; i < n; i++) { const a = x + (r() - 0.5) * spread, b = y + r() * 5, l = tall * r(); line(a, b, a + (r() - 0.5) * l, b - l, r() > 0.65 ? mid : ink, 0.3 + r() * 0.7, 0.2 + r() * 0.7); } };
  // open country: a low range far off and flat strokes of ground from y down. hills: how high the range is, 0 for none
  const land = (y, hills = 1) => {
    halo(315, 147, 310, 158, ink, 0.18);
    if (hills) for (let i = 0; i < 32; i++) { const q = []; for (let x = 0; x <= 640; x += 3) { const z = 1 - Math.abs(x - 320) / 320; q.push([x, y - 8 - (i * 0.8 + z * (0.8 * i + 14 * Math.sin(x / 47 + i * 0.023) + 10 * Math.sin(x / 24 + i * 0.04))) * hills]); } path(q, i === 31 ? mid : ink, i === 31 ? 0.85 : 0.56, 0.14 + i * 0.009); }
    floor(0, y, 640, 228 - y, 260);
  };
  const floor = (x, y, u, v, n = 160) => { for (let i = 0; i < n; i++) { const a = x + r() * u * 0.94, b = y + r() * v; line(a, b, Math.min(x + u, a + 6 + 65 * r()), b + r() * 2, r() > 0.86 ? light : mid, 0.33 + r() * 0.66, 0.05 + r() * 0.36); } };
  scene({ pen, day, ink, mid, light, gold, lamp, ground, wall, r, path, line, oval, box, halo, at, body, bird, tree, grass, land, floor });
};
})(globalThis);
