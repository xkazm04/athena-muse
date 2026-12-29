// Can somebody be made out of this picture? Measured on the picture alone, before anybody keeps it: how much of it is
// dark, whether something runs over its edge, and whether it falls apart into embers. And where in it she is.
(function () {
  'use strict';
  const { min, max, round } = Math;
  const { lightOf, embersIn, halved, heaps, Unfit } = window.Matter.own;

  /** So much of the picture is black at least, and so little of any side may be bright. A faint light that runs out over
   *  an edge is no cut, a bright piece there is. */
  const DARK = 0.66;
  const AT_EDGE = 0.06;
  /** Embers there have to be, and the share of them that is round. */
  const FEWEST = 300;
  const ROUND = 0.75;
  /** When one heap of light holds this share of all of it, it is a surface and no crowd of embers. */
  const SURFACE = 0.5;

  /** The share of the picture that is dark, and of the brightest side that is lit. */
  function* sidesOf(shine, w, h) {
    const wide = max(3, (w * 0.015) | 0);
    const [left, right, top, foot] = [0, 1, 2, 3];
    const lit = [0, 0, 0, 0];
    let dark = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = shine[y * w + x];
        if (v < 0.2) dark++;
        if (v <= 0.35) continue;
        if (x < wide) lit[left]++;
        if (x >= w - wide) lit[right]++;
        if (y < wide) lit[top]++;
        if (y >= h - wide) lit[foot]++;
      }
      yield;
    }
    return { dark: dark / (w * h), edge: max(...lit.map((n, i) => n / wide / (i < 2 ? h : w))) };
  }

  /** Where she is, with air around her, four wide to five high, so that everybody fills a frame alike. A hundredth of her
   *  light may fly out of it on either side. In points of the whole picture; it may reach beyond it. */
  function* frameOf(shine, w, h, all) {
    const [columns, rows] = [new Float64Array(w), new Float64Array(h)];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (shine[y * w + x] <= 0.1) continue;
        columns[x]++;
        rows[y]++;
      }
      yield;
    }
    const until = (counts, share) => {
      let [sum, i] = [0, 0];
      while (i < counts.length && sum < all * share) sum += counts[i++];
      return i;
    };
    const [x0, x1] = [until(columns, 0.012) * 2, (w - until(columns.slice().reverse(), 0.012) + 1) * 2];
    const [y0, y1] = [until(rows, 0.002) * 2, (h - until(rows.slice().reverse(), 0.01) + 1) * 2];
    const air = 0.09 * max(x1 - x0, y1 - y0);
    const high = min(2040, round(max(y1 - y0 + air, (x1 - x0 + air) * 1.25, 660) / 2) * 2);
    const wide = round((high * 0.8) / 2) * 2;
    const [x, y] = [round((x0 + x1) / 2 - wide / 2), round((y0 + y1) / 2 - high / 2)];
    return { x, y, w: wide, h: high };
  }

  /** The frame she is in, or `Unfit` with the reason. */
  function* fitsOf(picture) {
    const { w, h, l, top } = yield* halved(picture);
    const shine = l.map((v, i) => top[i] * 0.5 + v * 0.5);
    yield;
    const { dark, edge } = yield* sidesOf(shine, w, h);
    if (dark < DARK) throw new Unfit('bright');
    if (edge > AT_EDGE) throw new Unfit('edge');
    const lights = yield* heaps(w, h, (i) => shine[i] > 0.1, { corners: true });
    // a picture of specks has more of them than a call takes arguments
    const [all, most] = lights.reduce(([sum, large], { n }) => [sum + n, max(large, n)], [0, 0]);
    const embers = yield* embersIn(picture, yield* lightOf(picture));
    if (!embers) throw new Unfit('surface');
    const single = embers.filter((ember) => ember.long < 1.7).length;
    if (single < FEWEST || single < embers.length * ROUND) {
      // too few of them, or many that melt together: the next picture is drawn differently for each
      const melted = most > all * SURFACE || single >= FEWEST;
      throw new Unfit(melted ? 'surface' : 'sparse');
    }
    return yield* frameOf(shine, w, h, lights.reduce((sum, { n }) => sum + (n > 1 ? n : 0), 0));
  }

  Object.assign(window.Matter.own, { fitsOf });
})();
