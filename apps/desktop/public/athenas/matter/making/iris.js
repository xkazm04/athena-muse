// The iris of an eye that is open: is it a round eye, as an owl has it, or one between lids? And where is it? Everything
// in points of half the size; `sight` as in lids.js.
(function () {
  'use strict';
  const { min, max, abs, sqrt, exp, hypot, sin, cos, PI } = Math;
  const { readerOf } = window.Matter.own;

  /** A round eye goes out as a whole: 2.4 times as wide as the radius of its ring for an owl, 1.8 for a ball, 1.2 for a
   *  wolf, whose fur around the eye made a ring as well (measured on one of each). */
  const WHOLE = 1.5;
  /** And its ring lies elsewhere than between the lids: so far off, in both together, as a share of `apart`. */
  const OFF = 0.14;

  /** The ring in which the light went out: { x, y, r }. */
  function* ringAt(left, sight, [x, y], apart) {
    const at = readerOf(left, sight);
    let most = 0;
    for (let j = -0.2; j <= 0.2; j += 0.02)
      for (let i = -0.2; i <= 0.2; i += 0.02) most = max(most, at(x + i * apart, y + j * apart) * 0.8);
    const ring = (X, Y, r) => {
      let sum = 0;
      for (let i = 0; i < 24; i++) sum += min(most, at(X + r * cos((i * PI) / 12), Y + r * sin((i * PI) / 12)));
      return sum / 24;
    };
    let best = { v: -1 };
    for (let b = -0.2; b <= 0.11; b += 0.02) {
      for (let a = -0.1; a <= 0.11; a += 0.02)
        for (let s = 0.07; s <= 0.22; s += 0.01) {
          const [X, Y, r] = [x + a * apart, y + b * apart, s * apart];
          const inside = (ring(X, Y, r * 0.6) + ring(X, Y, r * 0.75) + ring(X, Y, r * 0.9)) / 3;
          const v = (inside - (ring(X, Y, r * 1.12) + ring(X, Y, r * 1.3)) / 2) * sqrt(s);
          if (v > best.v) best = { v, x: X, y: Y, r };
        }
      yield;
    }
    return best;
  }

  /** The two rings as [x, y, r], when these are round eyes; else null. `spots`: the light that went out. */
  function* roundOf(left, sight, places, eyes, spots, apart) {
    const rings = [];
    for (const place of places) rings.push(yield* ringAt(left, sight, place, apart));
    const wide = spots.reduce((sum, { x0, x1 }) => sum + x1 - x0, 0);
    const off = rings.reduce((sum, { x, y }, k) => sum + hypot(x - eyes[k].iris[0], y - eyes[k].iris[1]) / apart, 0);
    if (wide <= WHOLE * (rings[0].r + rings[1].r) || off <= OFF) return null;
    return rings.map(({ x, y, r }) => [x, y, r * 1.15]);
  }

  /**
   * An iris between lids: its lower half is a bright bow with a dark one around it (the upper is under the lid, the middle
   * a pupil), where the second picture shows something else; and the two of a face are alike in size and height. That its
   * light went out is not enough: fur beside an eye goes out a little too, and the closed lid may lie where the iris was.
   */
  function* betweenLids(sight, places, apart, turned) {
    const { now, then } = sight;
    const light = readerOf(now, sight);
    const changed = readerOf(now.map((v, i) => abs(v - then[i])), sight);
    const bow = (read, X, Y, r) => {
      let sum = 0;
      for (let i = 0; i <= 16; i++) sum += read(X + r * cos((i * PI) / 16), Y + r * sin((i * PI) / 16));
      return sum / 17;
    };
    const found = [];
    for (const [x, y] of places) {
      const all = [];
      for (let j = -0.16; j <= 0.161; j += 0.01) {
        for (let i = -0.16; i <= 0.161; i += 0.01)
          for (let s = 0.05; s <= 0.121; s += 0.01) {
            const [X, Y, r] = [x + i * apart, y + j * apart, s * apart];
            const bright = bow(light, X, Y, r * 0.6) * 0.5 + bow(light, X, Y, r * 0.82) * 0.5;
            const dark = bow(light, X, Y, r * 1.18) * 0.6 + bow(light, X, Y, r * 1.34) * 0.4;
            all.push([(bright - dark) * (bow(changed, X, Y, r * 0.6) + bow(changed, X, Y, r * 0.82)) * sqrt(s), X, Y, r]);
          }
        yield;
      }
      found.push(all.sort((a, b) => b[0] - a[0]).slice(0, 150));
      yield;
    }
    let [best, two] = [0, null];
    for (const a of found[0])
      for (const b of found[1]) {
        if (a[0] <= 0 || b[0] <= 0) continue;
        const alike = -(((a[3] - b[3]) / (apart * 0.03)) ** 2) - (turned ? 0.2 : 1) * ((a[2] - b[2]) / (apart * 0.05)) ** 2;
        const v = sqrt(a[0] * b[0]) * exp(alike);
        if (v > best) [best, two] = [v, [a.slice(1), b.slice(1)]];
      }
    return two;
  }

  Object.assign(window.Matter.own, { roundOf, betweenLids });
})();
