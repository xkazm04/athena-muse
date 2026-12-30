// Finds every ember in a picture. Nothing is laid over the picture, what is drawn is counted: every point of light
// runs uphill to the top it belongs to, and one top is one ember. Plain numbers, no model, and no number that belongs
// to one picture.
(function () {
  'use strict';
  const { min, max, round, hypot, sqrt } = Math;
  const { LINEAR, mix, blurred } = window.Matter.own;

  /** A picture full of noise, or a package made to keep the computer busy, has more. A head whose whole face is made
   *  of embers has 8,000 to 9,500 of them. */
  const MOST = 14000;
  /** Light below this belongs to no ember, and an ember whose top is below that is none. */
  const FAINT = 0.05;
  const TOP = 0.09;

  /** For every point the brightest of its neighbours, itself for a top, -1 in the dark and at the edge. */
  function* uphill(soft, w, h) {
    const up = new Int32Array(w * h).fill(-1);
    const around = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (soft[i] < FAINT) continue;
        let best = i;
        for (const o of around) {
          const j = i + o;
          const inside = j % w > 0 && j % w < w - 1 && j >= w && j < w * h - w;
          if (inside && (soft[j] > soft[best] || (soft[j] === soft[best] && j < best))) best = j;
        }
        up[i] = best;
      }
      yield;
    }
    return up;
  }

  /** The top a point runs to. Everybody on the way is told, so the next one finds it at once. */
  function topOf(up, from) {
    let top = from;
    while (up[top] !== top) top = up[top];
    for (let i = from; up[i] !== top; ) [up[i], i] = [top, up[i]];
    return top;
  }

  /** What was gathered about one top, as an ember: its middle, how wide it is, and how much longer than broad. */
  function emberOf({ light, x, y, xx, yy, xy, flux, top }) {
    const [mx, my] = [x / light, y / light];
    const [a, b, c] = [xx / light - mx * mx, yy / light - my * my, xy / light - mx * my];
    const apart = sqrt((a - b) ** 2 / 4 + c * c);
    const [long, broad] = [(a + b) / 2 + apart, max(0.05, (a + b) / 2 - apart)];
    return { x: mx + 0.5, y: my + 0.5, r: sqrt(max(0.15, (long + broad) / 2)), flux, top, long: sqrt(long / broad) };
  }

  /** [{ x, y, r: how wide, flux: its colour as light, top: how bright, long: 1 is round }], or null when there are
   *  far more than anybody could be made of. */
  function* embersIn({ w, h, data }, light) {
    const soft = yield* blurred(light, w, h, 1, 1);
    const up = yield* uphill(soft, w, h);
    const place = new Int32Array(w * h).fill(-1);
    const heaps = [];
    for (let i = 0; i < up.length; i++) {
      if (i % w === 0) yield;
      if (up[i] < 0) continue;
      const top = topOf(up, i);
      if (place[top] < 0) {
        place[top] = heaps.length;
        heaps.push({ light: 0, x: 0, y: 0, xx: 0, yy: 0, xy: 0, flux: [0, 0, 0], top: soft[top] });
      }
      const heap = heaps[place[top]];
      const v = LINEAR[min(255, round(light[i] * 255))];
      const [x, y] = [i % w, (i / w) | 0];
      heap.light += v;
      heap.x += v * x;
      heap.y += v * y;
      heap.xx += v * x * x;
      heap.yy += v * y * y;
      heap.xy += v * x * y;
      for (let k = 0; k < 3; k++) heap.flux[k] += LINEAR[data[i * 4 + k]];
    }
    yield;
    const found = heaps.filter((heap) => heap.top >= TOP && heap.light > 0);
    return found.length > MOST ? null : found.map(emberOf);
  }

  /** Embers by the field they lie in, so that whoever looks for neighbours does not have to look at all of them. */
  const CELL = 24;
  function fieldsOf(embers) {
    const wide = max(0, ...embers.map(({ x }) => (x / CELL) | 0)) + 5;
    const fields = [];
    embers.forEach(({ x, y }, i) => (fields[((y / CELL) | 0) * wide + ((x / CELL) | 0)] ??= []).push(i));
    /** The numbers of all that lie no more than two fields away, column by column. */
    return ({ x, y }, tell) => {
      const [a, b] = [(x / CELL) | 0, (y / CELL) | 0];
      for (let u = max(0, a - 2); u <= a + 2; u++) for (let v = max(0, b - 2); v <= b + 2; v++) fields[v * wide + u]?.forEach(tell);
    };
  }

  /** The few that lie closest to ember i, the closest first: { j, far }. */
  function nearestTo(embers, i, few, around) {
    const near = [];
    const ember = embers[i];
    around(ember, (j) => {
      const [dx, dy] = [embers[j].x - ember.x, embers[j].y - ember.y];
      const far = dx * dx + dy * dy;
      if (j === i || (near.length === few && far >= near[few - 1].far)) return;
      let at = near.length;
      while (at > 0 && near[at - 1].far > far) at--;
      near.splice(at, 0, { j, far });
      near.length = min(few, near.length);
    });
    for (const one of near) one.far = sqrt(one.far);
    return near;
  }

  /** Between an ember and those next to it lies the fine dust they throw off: computed, and dim. `free`: a place where
   *  something may be. */
  function* dustOf(embers, { free, seam, face, size, random }) {
    const each = min(9, round(16000 / max(1, embers.length)));
    const around = fieldsOf(embers);
    const dust = [];
    for (let i = 0; i < embers.length; i++) {
      if (i % 32 === 0) yield;
      const ember = embers[i];
      const near = nearestTo(embers, i, 5, around);
      if (!near.length) continue;
      for (let k = 0; k < each; k++) {
        const { far, j } = near[min(near.length - 1, (random() * 5) | 0)];
        const other = embers[j];
        const t = random();
        const aside = far * 0.2 * (random() + random() + random() - 1.5) * 2;
        const [nx, ny] = [-(other.y - ember.y) / max(far, 1), (other.x - ember.x) / max(far, 1)];
        const x = mix(ember.x, other.x, t) + nx * aside;
        const y = mix(ember.y, other.y, t) + ny * aside;
        // none between her lips
        if (!free(x, y) || (ember.y < seam !== other.y < seam && far > 6)) continue;
        const dim = hypot(x - face[0], y - face[1]) < 0.8 * size ? 0.45 : 1;
        const r = 0.55 + 0.35 * random();
        const top = (0.12 + 0.42 * random() ** 3) * mix(0.6, 1, ember.top) * dim;
        dust.push({ x, y, r, flux: ember.flux, top });
      }
    }
    return dust;
  }

  Object.assign(window.Matter.own, { embersIn, dustOf });
})();
