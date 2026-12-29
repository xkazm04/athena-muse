// Takes a picture apart: where every ember is, how loose it hangs and what colour it has, and what the light does on
// it. This is work of about half a second for a face of 9,000 embers. It is done once, in small steps, and kept for as
// long as the picture is, because the same being is made again for the day, for another place and for its films.
(function () {
  'use strict';
  const { min, max, abs, round, floor, ceil, hypot, sin } = Math;
  const own = window.Matter.own;
  const { clamp, mix, smooth, shareOf, blurred, calmly, opened, lightOf, litOf, brightest, embersIn, dustOf } = own;
  const { EYES, measuresOf, foldsOf, reliefOf, leanOf, leanPicture, sunOf } = own;

  /** With fewer than this there is nobody to be seen. */
  const FEWEST = 30;
  /** Pieces in one row of the table for the graphics card, and how many texels each of them has. */
  const IN_ROW = 128;
  const TEXELS = 3;

  /** How much of every point is hers, 0 to 255: all of it where pieces lie close together. The sides and the foot of
   *  the picture run out softly, or she would end there like a photograph. */
  function* coverOf(lit, { w, h, size }) {
    const close = yield* blurred(lit, w, h, size * 0.09, 2);
    const cover = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const waves = 7 * sin(x * 0.021) + 5 * sin(x * 0.053 + 1);
        const foot = smooth(h, h * 0.9, y + waves);
        const sides = smooth(0, w * 0.045, min(x, w - 1 - x) + 3 * sin(y * 0.03));
        const there = round(255 * smooth(0.015, 0.09, close[y * w + x])) / 255;
        cover[y * w + x] = round(there * foot * sides * 255);
      }
      yield;
    }
    return cover;
  }

  /**
   * How busy the picture is, 0 to 1: the share of places, at half size, where the next point is more than a tenth of
   * full light brighter or darker. The busier, the more every nod makes the screen flicker, so a busy one nods later
   * and lets the voice push less.
   */
  function* busyOf({ w, h, data }, cover) {
    const [W, H] = [w >> 1, h >> 1];
    const shine = Float64Array.from({ length: 256 }, (_, v) => (v / 255) ** 2.2);
    const at = (i) => {
      const [a, o] = [cover[i] / 255, i * 4];
      const of = (k) => shine[round(data[o + k] * a)];
      return 0.2126 * of(0) + 0.7152 * of(1) + 0.0722 * of(2);
    };
    const half = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * w + x) * 2;
        half[y * W + x] = (at(i) + at(i + 1) + at(i + w) + at(i + w + 1)) / 4;
      }
      yield;
    }
    let [steps, looked] = [0, 0];
    for (let y = 0; y < H - 1; y++) {
      for (let x = 0; x < W - 1; x++) {
        if (cover[(y * w + x) * 2] < 128) continue;
        const i = y * W + x;
        looked++;
        if (max(abs(half[i + 1] - half[i]), abs(half[i + W] - half[i])) > 0.1) steps++;
      }
      yield;
    }
    return smooth(0.17, 0.45, steps / max(1, looked));
  }

  /**
   * How many of her pieces a line across the frame meets while she nods. By day she is dark on light, and every one that
   * passes a point of the paper is a flash there: the closer they lie and the more of the frame the head fills, the
   * less it may turn, and the more the mouth follows the phrase and not each syllable.
   */
  function* linesOf({ w, h, data }, { eyesX, line, size }) {
    const on = (x, y) => brightest(data, (y * w + x) * 4) > 56;
    let [met, looked] = [0, 0];
    for (let y = 1; y < h; y += 2) {
      for (let x = 1; x < w; x++) {
        if (hypot((x - eyesX) * 0.9, y - line - 0.22 * size) >= size) continue;
        looked++;
        if (on(x, y) && !on(x - 1, y)) met++;
      }
      yield;
    }
    return ((met / max(1, looked)) * size * size) / h;
  }

  /** The colour of the whole being: every light in the picture counts by how much colour it has. */
  function* hueOf({ data }) {
    const sums = [0, 0, 0];
    for (let o = 0; o < data.length; o += 12) {
      if (o % 6144 === 0) yield;
      const high = brightest(data, o);
      if (high < 40) continue;
      const colour = (high - min(data[o], data[o + 1], data[o + 2])) / 255;
      for (let k = 0; k < 3; k++) sums[k] += data[o + k] * colour;
    }
    const most = max(...sums, 1e-6);
    return sums.map((v) => mix(0.1, 1, v / most));
  }

  /** The colour of the eyes, from the brightest of what lies in them. */
  function irisHueOf({ w, h, data }, { eyes }) {
    const sums = [0, 0, 0];
    let weight = 0;
    for (const { iris } of eyes) {
      const [cx, cy, r] = iris;
      for (let y = round(cy - r); y <= cy + r; y++)
        for (let x = round(cx - r); x <= cx + r; x++) {
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const o = (y * w + x) * 4;
          const v = brightest(data, o) ** 3;
          for (let k = 0; k < 3; k++) sums[k] += data[o + k] * v;
          weight += v;
        }
    }
    const most = max(1, ...sums);
    return sums.map((v) => mix(v / most, 1, 0.3));
  }

  /** How loose a place is, 0 to 1: far from the face, with little of her around it. */
  function* looseOf(lit, { w, h, size, face, chin, made }) {
    const near = yield* blurred(lit, w, h, size * 0.1, 2);
    const some = [];
    for (let i = 0; i < near.length; i += 11) {
      if (near[i] > 0.02) some.push(near[i]);
      if (i % 11264 === 0) yield;
    }
    const dense = shareOf(some, 0.9) || 1;
    return (x, y) => {
      const far = hypot((x - face[0]) / 0.85, y - face[1]) / size;
      const here = near[clamp(round(y), 0, h - 1) * w + clamp(round(x), 0, w - 1)] / dense;
      // of a body down to the waist only what flies off it alone is loose
      const body = made.crop === 'half' && y > chin[1];
      const alone = body ? 0.8 * (1 - smooth(0.05, 0.35, here)) : 0.3 + 0.7 * (1 - smooth(0.05, 0.8, here));
      return smooth(0.95, 2, far) * alone;
    };
  }

  /** Between the lids of an eye that glows or is a slit nothing of the picture stays: from and to where, from the open
   *  lid (0) to the closed one (1). A drawn eye keeps everything around its iris. */
  const CLEARED = { [EYES.glow]: [-0.15, 1.15], [EYES.slit]: [-0.2, 1] };

  /** Where no piece may be: in her eyes, and where her heart glows. Those are lights of their own. */
  function freeOf({ eyes, eyesAre, heart, heartless, size }) {
    const cleared = CLEARED[eyesAre];
    const between = ({ x: [x0, x1], rim, shut }, x, y) => {
      if (x <= x0 || x >= x1) return false;
      const u = ((x - x0) / (x1 - x0)) * 8;
      const i = min(7, u | 0);
      const [upper, lower] = [mix(rim[i], rim[i + 1], u - i), mix(shut[i], shut[i + 1], u - i)];
      return y > upper + (lower - upper) * cleared[0] && y < upper + (lower - upper) * cleared[1];
    };
    const inEye = (x, y) => {
      if (eyesAre === EYES.lids) return false;
      return eyes.some((eye) => hypot(x - eye.iris[0], y - eye.iris[1]) < eye.iris[2] * 1.3 || (cleared && between(eye, x, y)));
    };
    const inHeart = (x, y) => !heartless && hypot(x - heart[0], y - heart[1]) < 0.1 * size;
    return (x, y) => !inEye(x, y) && !inHeart(x, y);
  }

  /** Where the wind blows: to where her loose pieces have gone, and up, since warm air rises. */
  function windOf(pieces, looseness, { face, heart }) {
    let [x, y] = [0, 0];
    pieces.forEach((piece, i) => {
      const loose = looseness[i];
      if (piece.y >= heart[1] || loose <= 0.15) return;
      const far = hypot(piece.x - face[0], piece.y - face[1]) || 1;
      x += ((piece.x - face[0]) / far) * loose;
      y += ((piece.y - face[1]) / far) * loose;
    });
    const long = hypot(x, y);
    const wind = long > 1e-3 ? [x / long, y / long - 0.55] : [0, -1.55];
    const strong = hypot(...wind) || 1;
    return wind.map((v) => v / strong);
  }

  /** Everything the graphics card has to know of each piece: where it is and how wide, on which lip it lies; its colour
   *  and how bright it is; how loose it is and three numbers of chance. The first `count` are embers, the rest dust. */
  function* tableOf(pieces, count, loose, { seam }, random) {
    const h = max(1, ceil(pieces.length / IN_ROW));
    const data = new Float32Array(IN_ROW * TEXELS * h * 4);
    for (let i = 0; i < pieces.length; i++) {
      if (i % 256 === 0) yield;
      const { x, y, r, flux, top } = pieces[i];
      const ember = i < count;
      const most = max(...flux, 1e-6);
      const place = [x, y, ember ? clamp(r * 1.2, 0.85, 9) : r, y >= seam ? 1 : -1];
      const light = [...flux.map((v) => v / most), ember ? clamp(top * 1.45, 0, 1.25) : top];
      data.set([...place, ...light, loose[i], random(), random(), random()], i * TEXELS * 4);
    }
    return { w: IN_ROW * TEXELS, h, data };
  }

  /** The eyes as they were drawn, cut out of the picture. The cut begins and ends at whole blocks, so that the smaller
   *  copies the card makes of it are those of the whole picture. */
  function drawnEyesOf({ w, h, data }, { eyes }) {
    const BLOCK = 64;
    const edge = (v, most, way) => clamp(way(v / BLOCK) * BLOCK, 0, most);
    const reach = eyes.map(({ iris: [x, y, r] }) => [x - 2.5 * r - 32, y - 2.5 * r - 32, x + 2.5 * r + 32, y + 2.5 * r + 32]);
    const of = (k, pick) => pick(...reach.map((box) => box[k]));
    const [x0, y0] = [edge(of(0, min), w - 1, floor), edge(of(1, min), h - 1, floor)];
    const [x1, y1] = [edge(of(2, max), w, ceil), edge(of(3, max), h, ceil)];
    const cut = new Uint8Array((x1 - x0) * (y1 - y0) * 4);
    for (let y = y0; y < y1; y++) cut.set(data.subarray((y * w + x0) * 4, (y * w + x1) * 4), (y - y0) * (x1 - x0) * 4);
    for (let o = 3; o < cut.length; o += 4) cut[o] = 255;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, data: cut };
  }

  function* apart(picture, her, random) {
    const light = yield* lightOf(picture);
    const lit = yield* litOf(light, her.w);
    const cover = yield* coverOf(lit, her);
    const relief = yield* reliefOf(cover, her);
    const lean = yield* leanOf(relief, her);
    const [free, loose] = [freeOf(her), yield* looseOf(lit, her)];
    const every = yield* embersIn(picture, light);
    if (!every) throw new Error('There are far more pieces in the picture than she could be made of.');
    const embers = every.filter(({ x, y }) => free(x, y));
    yield;
    embers.sort((a, b) => b.top - a.top);
    yield;
    if (embers.length < FEWEST) throw new Error('Hardly any embers can be found in the picture.');
    const wind = windOf(embers, embers.map(({ x, y }) => loose(x, y)), her);
    yield;
    const dust = yield* dustOf(embers, { ...her, free, random });
    const pieces = [...embers, ...dust];
    const looseness = pieces.map(({ x, y }) => loose(x, y));
    yield;
    return {
      her,
      count: embers.length,
      all: pieces.length,
      table: yield* tableOf(pieces, embers.length, looseness, her, random),
      wind,
      relief,
      lean: leanPicture(lean, relief),
      sun: yield* sunOf(light, her, lean, relief),
      folds: foldsOf(her),
      hue: yield* hueOf(picture),
      irisHue: irisHueOf(picture, her),
      eyes: her.eyesAre === EYES.iris ? drawnEyesOf(picture, her) : null,
      busy: yield* busyOf(picture, cover),
      lines: yield* linesOf(picture, her),
    };
  }

  const kept = new WeakMap();

  /** What a picture says, once for as long as anybody holds its bytes. `random(seed)`: chance that is the same for
   *  everybody who has this package. */
  function takenOf(manifest, bytes, random) {
    const before = kept.get(bytes);
    if (before?.manifest === manifest) return before.taken;
    const taken = opened(bytes).then((picture) => calmly(apart(picture, measuresOf(manifest), random(manifest.seed + 91))));
    kept.set(bytes, { manifest, taken });
    taken.catch(() => kept.delete(bytes));
    return taken;
  }

  Object.assign(window.Matter.own, { takenOf });
})();
