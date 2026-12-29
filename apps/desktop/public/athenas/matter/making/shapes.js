// Shapes in a picture: the same picture at half its size, places that hang together, and a smooth line through a field
// from left to right. A place is an index, `y * w + x`.
(function () {
  'use strict';
  const { min, max, round, floor } = Math;
  const { clamp, mix } = window.Matter.own;

  /** The picture at half its size: three colours of 0 to 1, how bright (`l`) and the brightest of the three (`top`). */
  function* halved({ w: W, h: H, data }) {
    const [w, h] = [W >> 1, H >> 1];
    const [l, top] = [new Float32Array(w * h), new Float32Array(w * h)];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = (y * W + x) * 8;
        const of = (k) => (data[o + k] + data[o + 4 + k] + data[o + W * 4 + k] + data[o + W * 4 + 4 + k]) / 1020;
        const [r, g, b] = [of(0), of(1), of(2)];
        l[y * w + x] = r * 0.3 + g * 0.59 + b * 0.11;
        top[y * w + x] = max(r, g, b);
      }
      yield;
    }
    return { w, h, l, top };
  }

  const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const CORNERS = [[1, 1], [-1, 1], [1, -1], [-1, -1]];

  /**
   * Places that hang together where `is(i)` holds: [{ n: how many, x0, y0, x1, y1, cx, cy, sum }]. `weight(i)`: how much
   * a place counts for the middle and the sum. `corners`: two that touch at a corner hang together as well.
   */
  function* heaps(w, h, is, { weight = () => 1, corners = false } = {}) {
    const seen = new Uint8Array(w * h);
    const around = corners ? [...SIDES, ...CORNERS] : SIDES;
    const out = [];
    const open = [];
    for (let from = 0; from < seen.length; from++) {
      if (from % w === 0) yield;
      if (seen[from] || !is(from)) continue;
      const heap = { n: 0, sum: 0, x0: w, y0: h, x1: 0, y1: 0, cx: 0, cy: 0 };
      seen[from] = 1;
      open.push(from);
      while (open.length) {
        const i = open.pop();
        const [x, y, v] = [i % w, (i / w) | 0, weight(i)];
        heap.n++;
        heap.sum += v;
        heap.cx += x * v;
        heap.cy += y * v;
        [heap.x0, heap.x1] = [min(heap.x0, x), max(heap.x1, x)];
        [heap.y0, heap.y1] = [min(heap.y0, y), max(heap.y1, y)];
        for (const [a, b] of around) {
          const [X, Y] = [x + a, y + b];
          const j = Y * w + X;
          if (X < 0 || Y < 0 || X >= w || Y >= h || seen[j] || !is(j)) continue;
          seen[j] = 1;
          open.push(j);
        }
        if (heap.n % 4096 === 0) yield;
      }
      heap.cx /= heap.sum;
      heap.cy /= heap.sum;
      out.push(heap);
    }
    return out;
  }

  /** The cheapest way from the left to the right, one height for each column of [x0, x1]: a smooth line, since it costs
   *  `stiff` to climb. `cost(x, y)`: what a place costs. */
  function wayThrough(cost, { x0, x1, y0, y1, stiff }) {
    const [n, m] = [x1 - x0 + 1, y1 - y0 + 1];
    const costs = new Float32Array(n * m);
    const from = new Int8Array(n * m);
    for (let x = 0; x < n; x++)
      for (let y = 0; y < m; y++) {
        let [best, step] = [x ? 1e9 : 0, 0];
        for (let d = -2; x && d <= 2; d++) {
          if (y + d < 0 || y + d >= m) continue;
          const v = costs[(x - 1) * m + y + d] + stiff * d * d;
          if (v < best) [best, step] = [v, d];
        }
        costs[x * m + y] = best + cost(x0 + x, y0 + y);
        from[x * m + y] = step;
      }
    let y = 0;
    for (let q = 1; q < m; q++) if (costs[(n - 1) * m + q] < costs[(n - 1) * m + y]) y = q;
    const way = new Float32Array(n);
    for (let x = n - 1; x >= 0; x--) {
      way[x] = y0 + y;
      y += from[x * m + y];
    }
    return way;
  }

  /** Nine heights at equal steps along such a way, each the mean of a little of it. */
  function nineOf(way) {
    const last = way.length - 1;
    const wide = max(1, last / 20);
    return Array.from({ length: 9 }, (_, i) => {
      const at = mix(0, last, i / 8);
      let [sum, n] = [0, 0];
      for (let x = floor(at - wide); x <= at + wide; x++) [sum, n] = [sum + way[clamp(x, 0, last)], n + 1];
      return sum / n;
    });
  }

  /** A lid is one calm bow, whatever small thing the line has stumbled over: the parabola that lies closest to nine
   *  heights, and again without the two that lie farthest from it. */
  function bowed(nine) {
    const bow = (places) => {
      const [s, t] = [[0, 0, 0, 0, 0], [0, 0, 0]];
      for (const i of places) {
        const u = i / 4 - 1;
        for (let k = 0; k < 5; k++) s[k] += u ** k;
        for (let k = 0; k < 3; k++) t[k] += nine[i] * u ** k;
      }
      const det = (a, b, c) => a[0] * (b[1] * c[2] - c[1] * b[2]) - b[0] * (a[1] * c[2] - c[1] * a[2]) + c[0] * (a[1] * b[2] - b[1] * a[2]);
      const [a, b, c] = [s.slice(0, 3), s.slice(1, 4), s.slice(2, 5)];
      const whole = det(a, b, c) || 1;
      const [p, q, r] = [det(t, b, c) / whole, det(a, t, c) / whole, det(a, b, t) / whole];
      return (i) => p + q * (i / 4 - 1) + r * (i / 4 - 1) ** 2;
    };
    const every = nine.map((_, i) => i);
    const first = bow(every);
    const off = (i) => Math.abs(nine[i] - first(i));
    return every.map(bow(every.slice().sort((a, b) => off(a) - off(b)).slice(0, 7)));
  }

  /** Reads a field at any place, the nearest one at its edge. */
  const readerOf = (field, { w, h }) => (x, y) => field[clamp(round(y), 0, h - 1) * w + clamp(round(x), 0, w - 1)];

  Object.assign(window.Matter.own, { halved, heaps, wayThrough, nineOf, bowed, readerOf });
})();
