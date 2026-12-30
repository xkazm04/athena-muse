// What a flat picture knows of space, by rule: a head is a ball, what sticks out of it lies flatter, what hangs far
// from the face is loose. One value for every eighth point. And from which side the light falls on it.
(function () {
  'use strict';
  const { min, max, abs, round, hypot, sqrt, exp, sign, ceil } = Math;
  const { clamp, mix, smooth, blurred, LIT } = window.Matter.own;

  const CELL = 8;

  /** How deep inside the outline every cell lies: the distance to the ground, in two sweeps. */
  function* depthOf(inside, w, h) {
    const depth = Float32Array.from(inside, (v) => (v > 0.5 ? 1e4 : 0));
    const less = (i, j, far) => (depth[i] = min(depth[i], depth[j] + far));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (y) less(i, i - w, 1);
        if (x) less(i, i - 1, 1);
        if (x && y) less(i, i - w - 1, 1.41);
        if (y && x < w - 1) less(i, i - w + 1, 1.41);
      }
      yield;
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) {
        const i = y * w + x;
        if (y < h - 1) less(i, i + w, 1);
        if (x < w - 1) less(i, i + 1, 1);
        if (x < w - 1 && y < h - 1) less(i, i + w + 1, 1.41);
        if (y < h - 1 && x) less(i, i + w - 1, 1.41);
      }
      yield;
    }
    return depth;
  }

  /** How far every cell stands out: the ball of the head, the nose on it, and what lies flat around. */
  function* heightOf(depth, w, h, her) {
    const { size, face, line, seam, eyesX, mouthX, yaw } = her;
    const height = new Float32Array(depth.length);
    const tip = seam - 0.16 * size;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const [X, Y] = [x * CELL + CELL / 2, y * CELL + CELL / 2];
        const [u, v] = [(X - face[0]) / (0.7 * size), (Y - face[1]) / (1.05 * size)];
        const far = u * u + v * v;
        const ball = far < 1 ? 0.6 * sqrt(1 - far) : 0;
        const flat = 0.3 * (1 - exp((-min(depth[y * w + x], 200) * CELL) / (0.4 * size))) - 0.22;
        const middle = mix(eyesX, mouthX, clamp((Y - line) / (seam - line))) + yaw * 0.14 * size * smooth(line, tip, Y);
        const bridge = exp(-(((X - middle) / (0.13 * size)) ** 2));
        const nose = 0.13 * bridge * smooth(line - 0.05 * size, tip, Y) * smooth(tip + 0.1 * size, tip, Y);
        height[y * w + x] = max(ball - 0.02, flat) + nose;
      }
      yield;
    }
    return yield* blurred(height, w, h, (size / CELL) * 0.03, 2);
  }

  /**
   * Four values for every cell: how far it stands out, how much it belongs to the head, how loose it hangs, and how far
   * it is from the heart. `cover`: how much of a point is hers, 0 to 255.
   */
  function* reliefOf(cover, her) {
    const { w: W, h: H, size, face, chin, heart, reach } = her;
    const [w, h] = [ceil(W / CELL), ceil(H / CELL)];
    const inside = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        inside[y * w + x] = cover[min(H - 1, y * CELL + CELL / 2) * W + min(W - 1, x * CELL + CELL / 2)] / 255;
      }
    const height = yield* heightOf(yield* depthOf(inside, w, h), w, h, her);
    const data = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const [X, Y] = [x * CELL + CELL / 2, y * CELL + CELL / 2];
        const side = smooth(0.5, 1, abs(X - face[0]) / size);
        const head = 1 - smooth(chin[1] - (0.1 + 0.25 * side) * size, chin[1] + (0.5 + 0.45 * side) * size, Y);
        const loose = smooth(1.05, 2.1, hypot((X - face[0]) / 0.8, Y - face[1]) / size) * mix(0.25, 1, head);
        const away = clamp(hypot(X - heart[0], Y - heart[1]) / reach);
        data.set([height[y * w + x], head, loose, away], (y * w + x) * 4);
      }
      yield;
    }
    return { w, h, data };
  }

  /** One of the four values at a place of the picture. */
  function valueAt({ w, h, data }, X, Y, which) {
    const x = clamp(X / CELL - 0.5, 0, w - 1.001);
    const y = clamp(Y / CELL - 0.5, 0, h - 1.001);
    const [i, j] = [x | 0, y | 0];
    const at = (a, b) => data[((j + b) * w + i + a) * 4 + which];
    return mix(mix(at(0, 0), at(1, 0), x - i), mix(at(0, 1), at(1, 1), x - i), y - j);
  }

  /** Which way every cell leans: a direction that points out of the picture. */
  function* leanOf(relief, { size }) {
    const { w, h, data } = relief;
    const height = yield* blurred(Float32Array.from({ length: w * h }, (_, i) => data[i * 4]), w, h, (size / CELL) * 0.05, 2);
    const lean = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const at = (a, b) => height[clamp(y + b, 0, h - 1) * w + clamp(x + a, 0, w - 1)];
        const across = ((at(-1, 0) - at(1, 0)) * size) / (2 * CELL);
        const down = ((at(0, -1) - at(0, 1)) * size) / (2 * CELL);
        const long = hypot(across, down, 1);
        lean.set([across / long, down / long, 1 / long], (y * w + x) * 3);
      }
      yield;
    }
    return lean;
  }

  /** The same as a texture. */
  function leanPicture(lean, { w, h }) {
    const data = new Uint8Array(w * h * 4).fill(255);
    for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) data[i * 4 + k] = round((lean[i * 3 + k] * 0.5 + 0.5) * 255);
    return { w, h, data };
  }

  /** How bright the pieces of every cell are, where there are any: [how it leans to the side, that, the cell, all of it]. */
  function* litCells(light, { w: W, h: H }, lean, { w, h }) {
    const cells = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let [sum, n] = [0, 0];
        for (let b = 1; b < CELL; b += 2)
          for (let a = 1; a < CELL; a += 2) {
            const [X, Y] = [x * CELL + a, y * CELL + b];
            const v = X < W && Y < H ? light[Y * W + X] : 0;
            if (v > LIT) [sum, n] = [sum + v, n + 1];
          }
        if (n > 1) cells.push([lean[(y * w + x) * 3], Math.log(sum / n), y * w + x, sum]);
      }
      yield;
    }
    return cells;
  }

  /** Two rows of numbers that rise and fall together: 1, that have nothing to do with each other: 0. */
  function together(cells, a, b) {
    const mean = (k) => cells.reduce((sum, cell) => sum + cell[k], 0) / max(1, cells.length);
    const [ma, mb] = [mean(a), mean(b)];
    const co = (p, mp, q, mq) => cells.reduce((sum, cell) => sum + (cell[p] - mp) * (cell[q] - mq), 0);
    return co(a, ma, b, mb) / sqrt(max(1e-9, co(a, ma, a, ma) * co(b, mb, b, mb)));
  }

  /**
   * Where the one light comes from that falls on everything of hers, from above and from one side, and in the fourth
   * place what keeps her as bright as her picture. The picture tells the side only when what leans to it is plainly
   * brighter there (measured on fourteen: one says so with .25, the others lie below .11). Else it comes from where
   * she looks to, else from the left.
   */
  function* sunOf(light, her, lean, relief) {
    const cells = yield* litCells(light, her, lean, relief);
    const told = together(cells, 0, 1);
    const side = abs(told) > 0.2 ? sign(told) : her.yaw || -1;
    const sun = [side * 0.7, -0.5, 0.51];
    let [before, after] = [0, 0];
    for (const [, , i, sum] of cells) {
      const facing = lean[i * 3] * sun[0] + lean[i * 3 + 1] * sun[1] + lean[i * 3 + 2] * sun[2];
      before += sum;
      after += sum * mix(0.24, 1.55, smooth(0, 1, facing * 0.74 + 0.26));
    }
    return [...sun, clamp(before / max(after, 1e-6), 0.7, 1.4)];
  }

  Object.assign(window.Matter.own, { reliefOf, valueAt, leanOf, leanPicture, sunOf });
})();
