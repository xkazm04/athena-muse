// Where are the eyes and the mouth, when all of a face is black but for its embers? In the second picture the eyes are
// shut and the mouth is open (or the eyes are open, when they are shut in the first). An eye is a light that has gone
// out there: always two, level and alike. The mouth is what changed below them. Everything in points of half the size.
(function () {
  'use strict';
  const { min, max, abs, round, sqrt, exp } = Math;
  const { clamp, shareOf, blurred, heaps, Unfit } = window.Matter.own;

  /** Every place of a box that lies in the picture: `tell(x, y, i)`. */
  function within({ w, h }, x, y, rx, ry, tell) {
    for (let b = max(0, round(y - ry)); b <= min(h - 1, y + ry); b++)
      for (let a = max(0, round(x - rx)); a <= min(w - 1, x + rx); a++) tell(a, b, b * w + a);
  }

  /** What has changed from the first picture (`one`) to the second: `out`, what an eye does; `any`, whatever it is;
   *  `left`, light of the first that is gone in the second. */
  function* changesOf(one, two, shut) {
    const { w, h } = one;
    const [a, b] = [yield* blurred(one.top, w, h, w / 150, 2), yield* blurred(two.top, w, h, w / 150, 2)];
    // the second may be brighter or darker as a whole, but not everywhere else in its own way
    const shares = [];
    let gone = 0;
    for (let i = 0; i < a.length; i += 5) {
      if (a[i] <= 0.05) continue;
      if (b[i] > 0.02) shares.push(a[i] / b[i]);
      else gone++;
    }
    yield;
    const even = shares.length ? clamp(shareOf(shares, 0.5), 0.5, 2) : 1;
    const strange = shares.filter((v) => v / even > 2.2 || v / even < 0.45).length + gone;
    if (strange > (shares.length + gone) * 0.3) throw new Unfit('other', 'second');
    yield;
    const field = () => new Float32Array(w * h);
    const changes = { w, h, out: field(), any: field(), left: field(), most: 0 };
    const { out, any, left } = changes;
    for (let i = 0; i < a.length; i++) {
      if (i % w === 0) yield;
      const less = a[i] - b[i] * even;
      out[i] = max(0, shut ? -less : less);
      any[i] = abs(less);
      left[i] = max(0, less);
      changes.most = max(changes.most, out[i]);
    }
    // what an eye covers when it opens is gone as well
    if (shut) for (let i = 0; i < a.length; i++) if (out[i] > changes.most * 0.3) left[i] = a[i];
    return changes;
  }

  /** The two eyes among the places where light went out: level, alike, and as far apart as eyes are. */
  function* pairOf({ w, h, out, most }, turned) {
    const lights = yield* heaps(w, h, (i) => out[i] > most * 0.3, { weight: (i) => out[i] });
    const large = lights.filter((spot) => spot.x1 - spot.x0 > w * 0.012).sort((a, b) => b.sum - a.sum);
    let [best, pair] = [0, null];
    for (const a of large.slice(0, 14))
      for (const b of large.slice(0, 14)) {
        const [dx, dy] = [b.cx - a.cx, abs(b.cy - a.cy)];
        if (dx < w * 0.04 || dx > w * 0.5 || dy > dx * (turned ? 0.3 : 0.16)) continue;
        const alike = (min(a.sum, b.sum) / max(a.sum, b.sum)) ** (turned ? 0.5 : 1);
        const v = sqrt(a.sum * b.sum) * alike;
        if (v > best) [best, pair] = [v, [a, b]];
      }
    if (!pair) throw new Unfit('other_eyes', 'second');
    return pair;
  }

  /** Where the mouth is, or null when next to nothing has changed but the eyes: then there is none, and one is put where
   *  a face has it. Near where a face has it, or, if there is little, wherever below the eyes most has moved (a beak, a
   *  muzzle). */
  function* mouthOf(changes, pair, { yaw, long }) {
    const { w, h, any, left } = changes;
    const dx = pair[1].cx - pair[0].cx;
    const [cx, cy] = [(pair[0].cx + pair[1].cx) / 2, (pair[0].cy + pair[1].cy) / 2];
    const seek = (X, Y, sx, sy) => {
      let [sum, mx, my] = [0, 0, 0];
      for (let y = round(cy + dx * 0.25); y < min(h, cy + dx * 2.2); y++)
        for (let x = max(0, round(cx - dx * 1.1)); x < min(w, cx + dx * 1.1); x++) {
          const v = any[y * w + x] ** 2 * exp(-(((x - X) / sx) ** 2) - ((y - Y) / sy) ** 2);
          sum += v;
          mx += v * x;
          my += v * y;
        }
      return { sum, x: mx / sum, y: my / sum };
    };
    const [X, Y] = [cx + yaw * dx * 0.1, cy + dx * long];
    const wide = seek(X, Y, dx * 0.7, dx * 0.7);
    yield;
    let found = seek(X, Y, dx * (yaw ? 0.4 : 0.3), dx * 0.2);
    yield;
    if (found.sum < wide.sum * 0.03) found = seek(wide.x, wide.y, dx * 0.35, dx * 0.25);
    yield;
    let eyes = 0;
    for (const { cx: x, cy: y } of pair) within(changes, x, y, dx * 0.3, dx * 0.2, (_x, _y, i) => (eyes += any[i] ** 2));
    if (wide.sum < eyes * 0.003 || !(found.sum > 0)) return null;
    // only the first picture is ever shown, and the second may have moved what it changed: so the mouth lies where the
    // first one has light that is gone in the second. The lower lip is what has moved: the mouth is just above it
    const gone = goneAt(changes, found.x, found.y, dx * 0.3, dx * 0.45, dx * 0.15);
    return { x: found.x, y: gone.sum > found.sum * 0.01 ? gone.y - dx * 0.06 : found.y };
  }

  /** How much light of the first picture is gone in a box, and at what height most of it was. `near`: how close to the
   *  middle it has to be. */
  function goneAt(changes, x, y, rx, ry, near = 1e9) {
    let [sum, high] = [0, 0];
    within(changes, x, y, rx, ry, (_, b, i) => {
      const v = changes.left[i] ** 2 * exp(-(((b - y) / near) ** 2));
      sum += v;
      high += v * b;
    });
    return { sum, y: high / sum };
  }

  /** Eyes that are shut in the first picture: the lid lies where its light is gone, in both at the same height. */
  function shutAt(changes, pair) {
    const dx = pair[1].cx - pair[0].cx;
    let [best, down] = [0, 0];
    for (let o = round(-dx * 0.2); o <= dx * 0.8; o++) {
      const gone = pair.map(({ cx, cy }) => goneAt(changes, cx, cy + o, dx * 0.22, dx * 0.05).sum);
      const v = min(...gone) * exp(-((o / (dx * 0.6)) ** 2));
      if (v > best) [best, down] = [v, o];
    }
    return pair.map(({ cx, cy }) => [cx, cy + down]);
  }

  /** { eyes: two places, spots: the light that went out in each, mouth: a place or null, left } */
  function* foundIn(one, two, { shut, yaw, long }) {
    const changes = yield* changesOf(one, two, shut);
    const spots = yield* pairOf(changes, yaw !== 0);
    const mouth = yield* mouthOf(changes, spots, { yaw, long });
    const eyes = shut ? shutAt(changes, spots) : spots.map(({ cx, cy }) => [cx, cy]);
    return { eyes, spots, mouth, left: changes.left };
  }

  Object.assign(window.Matter.own, { foundIn });
})();
