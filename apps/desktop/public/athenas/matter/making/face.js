// Where everything of a face is, out of its two pictures: eyes, mouth, chin, heart and the top of the head, as the
// manifest of a package has it. Found once, when somebody is made. Plain numbers, no model.
(function () {
  'use strict';
  const { min, max, abs, round, sqrt, exp, hypot } = Math;
  const own = window.Matter.own;
  const { clamp, mix, smooth, blurred, POSE, halved, wayThrough, nineOf, readerOf } = own;
  const { foundIn, linesOf, sized, asSlit, asGlow, asRound, roundOf, betweenLids } = own;

  /** Both eyes, by the way she looks. */
  function* eyesOf(sight, { eyes: places, spots, left }, { looks, yaw }) {
    const apart = places[1][0] - places[0][0];
    const shut = looks === 'lids';
    const lines = (at) => at.map((place) => sized(linesOf(sight, place, apart, shut), apart));
    const eyes = lines(places);
    yield;
    if (looks === 'slit') eyes.forEach((eye) => asSlit(eye, apart));
    if (looks === 'glow') eyes.forEach((eye, k) => asGlow(eye, spots[k], apart));
    if (looks !== 'iris') return eyes;
    const rings = yield* roundOf(left, sight, places, eyes, spots, apart);
    if (rings) {
      eyes.forEach((eye, k) => asRound(eye, rings[k], apart));
      return eyes;
    }
    const irises = yield* betweenLids(sight, places, apart, yaw !== 0);
    if (!irises) return eyes;
    const off = (k) => hypot(irises[k][0] - places[k][0], irises[k][1] - places[k][1]) > apart * 0.06;
    // the lids were looked for in the wrong place when the iris lies elsewhere
    const again = off(0) || off(1) ? lines(irises.map(([x, y]) => [x, y])) : eyes;
    again.forEach((eye, k) => (eye.iris = irises[k]));
    return again;
  }

  /** How bright a row is on the whole, `wide` to each side of the middle of her mouth. */
  const rowOf = ({ w, h, raw }, x, wide) => (y) => {
    let [sum, n] = [0, 0];
    for (let a = round(x - wide); a <= x + wide; a++) [sum, n] = [sum + raw[clamp(round(y), 0, h - 1) * w + a], n + 1];
    return sum / n;
  };

  /** Her mouth: rows of light under the nose; the cut goes through the dark between the first and the last of them. */
  function mouthOf(sight, x, y, apart) {
    const wide = apart * 0.62;
    const row = rowOf(sight, x, wide * 0.3);
    const [y0, y1] = [round(y - apart * 0.22), round(y + apart * 0.22)];
    const rows = Array.from({ length: y1 - y0 + 1 }, (_, i) => row(y0 + i));
    const bright = max(...rows) * 0.3;
    let [gap, last, best] = [[y - 1, y + 1], -1, 0];
    rows.forEach((v, i) => {
      if (v <= bright) return;
      if (last >= 0 && i - last > 1) {
        const middle = y0 + (last + i) / 2;
        const size = (i - last) * exp(-(((middle - y) / (apart * 0.16)) ** 2));
        if (size > best) [best, gap] = [size, [y0 + last + 1, y0 + i - 1]];
      }
      last = i;
    });
    const [x0, x1] = [round(x - wide / 2), round(x + wide / 2)];
    const cut = (gap[0] + gap[1]) / 2;
    const light = readerOf(sight.now, sight);
    const cost = (a, b) => 0.8 - min(0.8, 1 - min(1, light(a, b) * 3)) + 0.02 * abs(b - cut);
    const [top, foot] = [round(gap[0] - 1), round(gap[1] + 1)];
    return { x: [x0, x1], seam: nineOf(wayThrough(cost, { x0, x1, y0: top, y1: max(foot, top + 3), stiff: 0.08 })) };
  }

  /** Her chin: the lowest light of the face in the middle, near where a face has it. */
  function chinOf(sight, mouth, { x, line, apart, yaw, pitch }) {
    const guess = line + max(apart * (pitch ? 0.6 : 1.2), (mouth.y - line) * (1.5 - 0.06 * abs(pitch)));
    const row = rowOf(sight, mouth.x, apart * 0.62 * 0.2);
    let [best, at] = [-1, guess];
    for (let y = round(guess - apart * 0.16); y <= guess + apart * 0.16; y++) {
      const v = row(y) * exp(-(((y - guess) / (apart * 0.11)) ** 2));
      if (v > best) [best, at] = [v, y];
    }
    return [yaw ? mouth.x : mix(mouth.x, x, 0.5), best > 0.02 ? at : guess];
  }

  /** Her heart: the strongest single glow in the middle below her chin. A turned or bowed body does not hang straight
   *  below the eyes, and a bowed face is short: `size` is that of her head all the same. */
  function* heartOf({ w, h, raw }, chin, { x, line, apart, yaw }, made) {
    const size = max(chin[1] - line, apart * 1.2);
    if (made.heart === 'none') return [x, chin[1] + size * 0.5];
    const throat = made.heart === 'throat';
    const glow = yield* blurred(raw.map((v) => v ** 2.2), w, h, size * 0.02, 2);
    const side = apart * (yaw || made.crop === 'half' ? 0.7 : 0.3);
    let [best, at] = [0, null];
    for (let y = round(chin[1] + size * (throat ? 0.05 : 0.2)); y < min(h - 2, chin[1] + size * (throat ? 0.6 : 1.5)); y++)
      for (let a = max(0, round(x - apart)); a < min(w, x + apart); a++) {
        const v = glow[y * w + a] * exp(-(((a - x) / side) ** 2));
        if (v > best) [best, at] = [v, [a, y]];
      }
    return best >= 0.01 ? at : [x, chin[1] + size * (throat ? 0.3 : 0.8)];
  }

  /** The top of her head: the first row with light above her eyes. */
  function crownOf({ w, raw }, chin, { x, line, apart }) {
    for (let y = 0; y < line - apart * 0.4; y++) {
      let n = 0;
      for (let a = round(x - apart * 0.3); a < x + apart * 0.3; a++) if (raw[y * w + a] > 0.1) n++;
      if (n > apart * 0.03) return [x, y];
    }
    return [x, line - (chin[1] - line) * 0.8];
  }

  /** How her mouth opens and her chin sinks, from its line and her chin. In points of the whole picture. */
  function opening({ x, seam }, chin) {
    const wide = x[1] - x[0];
    const height = wide * 0.36;
    const end = chin[1] + (chin[1] - seam[4]) * 0.9;
    const lips = (chin[1] - seam[4]) / (end - seam[4]);
    return {
      ...{ x, seam, end, height },
      open: [x[0] + wide * 0.06, x[1] - wide * 0.06],
      top: seam.map((v) => v - wide * 0.02),
      bottom: seam.map((v, i) => v + height * sqrt(max(0, 1 - (i / 4 - 1) ** 2))),
      fall: Array.from({ length: 9 }, (_, i) => height * mix(1, 0.8, clamp(i / 8 / lips)) * smooth(1, lips, i / 8)),
    };
  }

  const twice = (v) => (Array.isArray(v) ? v.map(twice) : v * 2);

  /** The two pictures and how she was made: { places, mute: she has no mouth that could be found }. */
  function* faceOf(picture, second, made) {
    const [yaw, pitch] = POSE[made.pose] ?? POSE.front;
    const looks = made.eyes;
    const [one, two] = [yield* halved(picture), yield* halved(second)];
    const { w, h } = one;
    // what a pose does to a face: a turned one is narrower and its mouth moves to the side it looks to
    const long = yaw ? 1.15 : 1;
    const seen = yield* foundIn(one, two, { shut: looks === 'lids', yaw, long });
    const sight = { w, h, raw: one.top, now: yield* blurred(one.top, w, h, 1, 1), then: yield* blurred(two.top, w, h, 1, 1) };
    const eyes = yield* eyesOf(sight, seen, { looks, yaw });
    const [[lx, ly], [rx, ry]] = seen.eyes;
    const measures = { x: (lx + rx) / 2, line: (ly + ry) / 2, apart: rx - lx, yaw, pitch };
    const { x, line, apart } = measures;
    const at = seen.mouth ?? { x: x + yaw * apart * 0.1, y: line + apart * long };
    const middle = { x: yaw ? at.x : mix(at.x, x, 0.5), y: at.y };
    const lips = mouthOf(sight, middle.x, middle.y, apart);
    yield;
    const chin = chinOf(sight, middle, measures);
    const heart = yield* heartOf(sight, chin, measures, made);
    const crown = crownOf(sight, chin, measures);
    return {
      places: {
        eyes: eyes.map((eye) => Object.fromEntries(Object.entries(eye).map(([part, v]) => [part, twice(v)]))),
        mouth: opening({ x: twice(lips.x), seam: twice(lips.seam) }, twice(chin)),
        ...{ chin: twice(chin), crown: twice(crown), heart: twice(heart) },
      },
      mute: !seen.mouth,
    };
  }

  Object.assign(window.Matter.own, { faceOf });
})();
