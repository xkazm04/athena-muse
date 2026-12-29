// Numbers that the other files here share, and the way every long work here is done: in small steps, so that the page
// never waits for one. Such a work is a generator; it stops at every `yield`, and `calmly` gives the page its turn.
(function () {
  'use strict';
  const { min, max, round } = Math;

  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const mix = (a, b, x) => a + (b - a) * x;
  const smooth = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

  /** The number below which a share of them lies: `.5` is the middle one. */
  function shareOf(numbers, share) {
    const sorted = Float32Array.from(numbers).sort();
    return sorted.length ? sorted[min(sorted.length - 1, (sorted.length * share) | 0)] : 0;
  }

  /** A smooth line through nine heights, at u from 0 to 1. */
  function through(heights, u) {
    const at = clamp(u) * 8;
    const i = min(7, at | 0);
    const t = at - i;
    const [a, b, c, d] = [heights[max(0, i - 1)], heights[i], heights[i + 1], heights[min(8, i + 2)]];
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
  }

  /** The field made soft by `times` boxes of radius r, which three times is close to a round brush. */
  function* blurred(field, w, h, r, times = 3) {
    const reach = max(1, round(r));
    const share = 1 / (2 * reach + 1);
    const out = Float32Array.from(field);
    const across = new Float32Array(field.length);
    const sums = new Float64Array(w);
    for (let time = 0; time < times; time++) {
      for (let y = 0; y < h; y++) {
        const row = y * w;
        let sum = out[row] * (reach + 1);
        for (let i = 0; i < reach; i++) sum += out[row + min(i, w - 1)];
        for (let x = 0; x < w; x++) {
          sum += out[row + min(x + reach, w - 1)] - (x > 0 ? out[row + max(x - reach - 1, 0)] : out[row]);
          across[row + x] = sum * share;
        }
        yield;
      }
      for (let x = 0; x < w; x++) sums[x] = across[x] * (reach + 1);
      for (let i = 0; i < reach; i++) {
        const row = min(i, h - 1) * w;
        for (let x = 0; x < w; x++) sums[x] += across[row + x];
      }
      for (let y = 0; y < h; y++) {
        const comes = min(y + reach, h - 1) * w;
        const goes = max(y - reach - 1, 0) * w;
        for (let x = 0; x < w; x++) {
          sums[x] += across[comes + x] - across[goes + x];
          out[y * w + x] = sums[x] * share;
        }
        yield;
      }
    }
    return out;
  }

  /** Numbers as halves of a float, for textures that every card can smooth. */
  function halves(numbers) {
    const whole = new Float32Array(1);
    const bits = new Int32Array(whole.buffer);
    return Uint16Array.from(numbers, (v) => {
      whole[0] = v;
      const [sign, power, rest] = [(bits[0] >> 16) & 0x8000, ((bits[0] >> 23) & 255) - 112, (bits[0] >> 13) & 0x3ff];
      if (power <= 0) return sign;
      return power >= 31 ? sign | 0x7bff : sign | (power << 10) | rest;
    });
  }

  /** So long one step may take, in ms: with what the page draws itself it stays under a sixtieth of a second. */
  const STEP_MS = 6;
  const turn = () => {
    // a timer would be held back to one a second while the window is hidden, a message is not
    const { port1, port2 } = new MessageChannel();
    return new Promise((done) => {
      port1.onmessage = () => {
        port1.close();
        done();
      };
      port2.postMessage(null);
    });
  };

  /** Does a work to its end, a small step at a time. `signal`: it can be given up. */
  async function calmly(work, { signal } = {}) {
    let since = performance.now();
    for (;;) {
      const { done, value } = work.next();
      if (done) return value;
      if (performance.now() - since < STEP_MS) continue;
      await turn();
      signal?.throwIfAborted();
      since = performance.now();
    }
  }

  Object.assign(window.Matter.own, { clamp, mix, smooth, shareOf, through, blurred, halves, calmly });
  window.Matter.calmly = calmly;
})();
