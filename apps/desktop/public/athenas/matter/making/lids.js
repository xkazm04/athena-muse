// The lines of an eye: from where to where it reaches, its upper lid while it is open, and where that lid lies when it is
// shut. And what the way she looks means for them. Everything in points of half the size, as `sight` says: `w`, `h`,
// `now` (the first picture), `then` (the second), both a little soft, and `raw`, the first as it is.
(function () {
  'use strict';
  const { min, max, round, fround } = Math;
  const { clamp, mix, wayThrough, nineOf, bowed } = window.Matter.own;

  /** Light in a box, measured against the brightest of it, so that a thin line counts as much as a wide one. */
  function lightIn(field, { w, h }, [x0, x1], [y0, y1]) {
    let most = 0.02;
    for (let y = max(0, y0); y <= min(h - 1, y1); y++)
      for (let x = max(0, x0); x <= min(w - 1, x1); x++) most = max(most, field[y * w + x]);
    return (x, y) => {
      const inside = x >= max(0, x0 - 2) && x <= min(w - 1, x1 + 2) && y >= max(0, y0 - 4) && y <= min(h - 1, y1 + 4);
      return inside ? fround(min(1, (field[y * w + x] / most) * 1.6)) : 0;
    };
  }

  /** The brightest smooth line of a lid, as one bow. `away(x, y)`: what it costs to lie where a lid does not. */
  const lidOf = (light, away, [x0, x1], [y0, y1]) =>
    bowed(nineOf(wayThrough((x, y) => 0.8 - min(0.8, light(x, y)) + away(x, y), { x0, x1, y0, y1: max(y1, y0 + 3), stiff: 0.04 })));

  /** One eye around [x, y]. `apart`: how far the two are from each other, `shut`: they are in the first picture. */
  function linesOf(sight, [x, y], apart, shut) {
    const { w, h, raw, now, then } = sight;
    const across = [round(x - apart * 0.34), round(x + apart * 0.34)];
    const down = [round(y - apart * 0.17), round(y + apart * 0.17)];
    const below = [round(y - apart * 0.02), round(y + apart * 0.24)];
    let [sum, high] = [0, 0];
    for (let b = max(0, down[0]); b <= min(h - 1, down[1]); b++)
      for (let a = max(0, across[0]); a <= min(w - 1, across[1]); a++) {
        const v = raw[b * w + a] ** 2;
        sum += v;
        high += v * b;
      }
    const middle = sum > 0 ? high / sum : y;
    const open = lightIn(now, sight, across, down);
    const closed = lightIn(shut ? now : then, sight, across, below);
    const lit = (light, a, [from, to]) => {
      for (let b = from; b <= to; b++) if (light(a, b) > 0.5) return true;
      return false;
    };
    // outwards from the middle, until nothing of it is lit for a while
    const reach = (way) => {
      let [end, dark] = [x, 0];
      for (let a = round(x); (way > 0 ? a < across[1] : a > across[0]) && dark < apart * 0.05; a += way) {
        if (lit(open, a, down) || lit(closed, a, below)) [end, dark] = [a, 0];
        else dark++;
      }
      return end;
    };
    let [left, right] = [reach(-1), reach(1)];
    if (right - left < apart * 0.25) [left, right] = [x - apart * 0.24, x + apart * 0.24];
    [left, right] = [round(left), round(right)];
    const bow = (a, deep) => deep * apart * (1 - (((a - left) / (right - left)) * 2 - 1) ** 2);
    const over = (a, b) => 0.35 * ((b - middle + bow(a, 0.095)) / (apart * 0.055)) ** 2;
    const under = (a, b) => 0.3 * ((b - middle - bow(a, 0.125)) / (apart * 0.09)) ** 2;
    const upper = lidOf(open, over, [left, right], [round(middle - apart * 0.16), round(middle + apart * 0.03)]);
    const lower = lidOf(closed, under, [left, right], [round(middle - apart * 0.03), round(middle + apart * 0.24)]);
    const rim = upper.map((v, i) => min(v, lower[i] - 1.5));
    return { x: [left, right], rim, shut: lower, crease: rim.map((v) => v - apart * 0.05), iris: [x, y, 0] };
  }

  /** How large the iris is, by how far the eye opens, and that it lies between the lids. */
  function sized(eye, apart) {
    const { rim, shut, x, iris } = eye;
    const opens = max(...shut.map((v, i) => v - rim[i]));
    const u = clamp((iris[0] - x[0]) / (x[1] - x[0])) * 8;
    const k = min(7, u | 0);
    const between = mix((rim[k] + shut[k]) / 2, (rim[k + 1] + shut[k + 1]) / 2, u - k);
    eye.iris = [iris[0], mix(iris[1], between, 0.6), clamp(opens * 0.4, apart * 0.06, apart * 0.11)];
    return eye;
  }

  /** The lids as two level bows around a height. */
  function level(eye, y, up, down, apart) {
    const bow = (i) => 1 - (i / 4 - 1) ** 2;
    eye.rim = eye.rim.map((_, i) => y - up * bow(i));
    eye.shut = eye.shut.map((_, i) => y + down * bow(i));
    eye.crease = eye.rim.map((v) => v - apart * 0.05);
    eye.iris[1] = y;
  }

  /** A slit is one level line, where the picture has it. */
  function asSlit(eye, apart) {
    level(eye, eye.rim[4], 0, 0, apart);
    eye.rim = eye.rim.map((v) => v - apart * 0.025);
    eye.shut = eye.shut.map((v) => v + apart * 0.035);
    eye.iris[2] = apart * 0.06;
  }

  /** An eye that is only light is just the light that went out. */
  function asGlow(eye, { x0, x1, y0, y1 }, apart) {
    const edge = apart * 0.02;
    eye.x = [x0 - edge, x1 + edge];
    level(eye, (y0 + y1) / 2, (y1 - y0) / 2 + edge, (y1 - y0) / 2 + edge, apart);
    eye.iris = [(x0 + x1) / 2, eye.iris[1], (y1 - y0) / 2];
  }

  /** A round eye, an owl's: the lids go around it. */
  function asRound(eye, [x, y, r], apart) {
    eye.x = [x - r * 1.25, x + r * 1.25];
    level(eye, y, r * 1.05, r * 1.05, apart);
    eye.iris = [x, y, r];
  }

  Object.assign(window.Matter.own, { linesOf, sized, asSlit, asGlow, asRound });
})();
