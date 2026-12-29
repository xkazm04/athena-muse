// How a film of her for the row of seats is taken (ADR 0109, 0192): at which seconds she is looked at while she
// wakes up, where her picture lies in it, and how she is taken off her ground. Two take films with it: the window, of
// an Athena who was just installed (src/lumen/athenas/films.ts), and scripts/athenas/films.mjs in Chrome, of the
// eleven. Whoever takes one has the canvas and the being; here is only arithmetic, and it can stop at every `yield`,
// so that a window somebody works in never waits for it.
(function () {
  'use strict';

  /** Every moment is painted this many times larger and then made small: thin lines stay lines. */
  const LARGER = 3;
  /** Where every pair of eyes stands in a film, and how far it is from there to the chin, in px of the film. */
  const EYES = 148;
  const FACE = 92;
  /** Seconds in which her eyes open after the moment of rest, and until the film ends. */
  const OPENS = 0.55;
  const AWAKE = 0.95;
  /** Asleep her head is bowed a little; waking up lifts it. Degrees. */
  const BOWED = -9;
  const LIFTED = 1.5;
  /**
   * She fades out all around, in a round shape and not along the sides of a picture: `middle` is its height,
   * `wide` and `up` and `down` reach from there to where nothing of her is left, in px of the film. From
   * `begins` of that way on she grows fainter. Her name stands at the foot, where she is gone.
   */
  const ROUND = { middle: 158, wide: 150, up: 196, down: 172, begins: 0.66 };
  /** Transparency in this many steps. Nobody sees them, because the colour makes up for every one. */
  const STEPS = 8;
  /** 0 to 1. From here down, thin lines lose their colour and begin to show noise, looked at by eye. */
  const QUALITY = 0.55;
  /** A seat in the row is about so many times smaller than its film, and the strongest hundredth of it is what one knows
   *  her by. `least` of a seat says how strong that has to be; she gets up to `MOST_GAIN` times her light for it. */
  const SHRUNK = 4;
  const KNOWN_BY = 0.01;
  const MOST_GAIN = 3;
  /** What is fainter than this is a shadow or the haze around her, and stays as faint as it is. */
  const FAINT = [0.03, 0.14];
  /** Rows of a film that are worked on between two `yield`s: well under a thousandth of a second each. */
  const ROWS = 8;

  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  /** Runs one of the works below from its beginning to its end. */
  const whole = (work) => {
    for (;;) {
      const { done, value } = work.next();
      if (done) return value;
    }
  };

  // ---------- her ----------

  /** The second of waking that a moment of the film shows: up to the rest, and then until she is awake. */
  function secondOf(i, seat, film) {
    if (i <= film.rest) return seat.from + ((seat.rest - seat.from) * i) / film.rest;
    return seat.rest + (AWAKE * (i - film.rest)) / (film.moments - 1 - film.rest);
  }

  /** Her eyes stay shut until all of her is there, longer than on the stage; then they open, on you. */
  function heldAt(second, seat) {
    const since = second - seat.rest;
    const lid = 1 - smooth(0.04, OPENS, since);
    const pitch = BOWED + (LIFTED - BOWED) * smooth(0, AWAKE * 0.9, since);
    return { eyes: { left: lid, right: lid, x: 0, y: 0 }, head: { yaw: 0, pitch, roll: 0 } };
  }

  /** Where her picture goes so that eyes, size and middle come out as the seat says. */
  function placeOf(seat, film, larger = LARGER) {
    const k = ((FACE * (seat.size ?? 1)) / (seat.chin - seat.eyes)) * larger;
    const left = (film.width * larger) / 2 - seat.x * k;
    const top = (EYES + (seat.down ?? 0)) * larger - seat.eyes * k;
    return { W: film.width * larger, H: film.height * larger, dpr: 1, to: [left, top, k], line: -1 };
  }

  // ---------- taking her off her ground ----------

  /** How much of her there is at a place: the least cover with which her colour over any ground looks as painted. */
  function coverOf(data, i, ground) {
    let cover = 0;
    for (let j = 0; j < 3; j++) {
      const [v, g] = [data[i + j], ground[j]];
      cover = Math.max(cover, v > g ? (v - g) / (255 - g) : (g - v) / g);
    }
    return cover;
  }

  /** How much of her is left at a place. */
  function fadeAt(x, y, seat, film) {
    const across = (x - (film.width - 1) / 2) / (ROUND.wide * (seat.reach ?? 1));
    const along = (y - ROUND.middle) / (y < ROUND.middle ? ROUND.up : (seat.foot ?? ROUND.down));
    const above = seat.top ? smooth(0, seat.top, y) : 1;
    return above * (1 - smooth(ROUND.begins, 1, Math.hypot(across, along)));
  }

  /** Runs along one direction and puts the result of `f` over the neighbours into a new field. */
  function* along(field, film, dx, dy, reach, f) {
    const { width: w, height: h } = film;
    const out = new Float32Array(field.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        out[y * w + x] = f((d) => {
          const [u, v] = [Math.min(w - 1, Math.max(0, x + d * dx)), Math.min(h - 1, Math.max(0, y + d * dy))];
          return field[v * w + u];
        }, reach);
      }
      if (y % ROWS === 0) yield;
    }
    return out;
  }
  function* both(field, film, reach, f) {
    return yield* along(yield* along(field, film, 1, 0, reach, f), film, 0, 1, reach, f);
  }

  function largest(at, reach) {
    let m = 0;
    for (let d = -reach; d <= reach; d++) m = Math.max(m, at(d));
    return m;
  }
  function softened(at, reach) {
    let [sum, all] = [0, 0];
    for (let d = -reach; d <= reach; d++) {
      const g = Math.exp(-3 * (d / reach) ** 2);
      sum += at(d) * g;
      all += g;
    }
    return sum / all;
  }

  /**
   * One silhouette for the whole film: solid wherever anything of her ever is, soft around it, in a few steps.
   * It is the same in every moment, so it costs almost nothing in the file, and she hides what lies behind her.
   */
  function* silhouette(data, seat, film, ground) {
    const { width: w, height: h, columns } = film;
    const most = new Float32Array(w * h);
    const row = w * columns * 4;
    for (let i = 0; i < data.length; i += 4) {
      const [x, y] = [((i / 4) % (w * columns)) % w, Math.floor(i / 4 / (w * columns)) % h];
      const place = y * w + x;
      most[place] = Math.max(most[place], coverOf(data, i, ground) * fadeAt(x, y, seat, film));
      if (i % row === 0) yield;
    }
    const around = yield* both(yield* both(most, film, 8, largest), film, 8, softened);
    return most.map((cover, i) => Math.min(1, Math.ceil(Math.max(cover, smooth(0.01, 0.1, around[i])) * STEPS - 0.02) / STEPS));
  }

  /** Thin lines of light lose some of it when they are made small. Whoever has nothing else gets it back. */
  function brighten(data, gain, ground) {
    for (let i = 0; i < data.length; i += 4)
      for (let j = 0; j < 3; j++) if (data[i + j] > ground[j]) data[i + j] = ground[j] + (data[i + j] - ground[j]) * gain;
  }

  /** The gain a cover gets: nothing below `FAINT`, and never more than there is room for. */
  const lifted = (cover, gain) => Math.min(1, cover * (1 + (gain - 1) * smooth(FAINT[0], FAINT[1], cover)));

  /**
   * Many small things are a haze when they are made small. How much stronger she has to be so that one knows her in her
   * seat: measured at the moment of rest, at the size of a seat.
   */
  function* gainFor(data, seat, film, ground) {
    const { width: w, height: h, columns } = film;
    const rest = Math.min(film.rest, film.moments - 1);
    const [left, top] = [(rest % columns) * w, Math.floor(rest / columns) * h];
    const cover = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const from = (top + y) * w * columns + left;
      for (let x = 0; x < w; x++) cover[y * w + x] = coverOf(data, (from + x) * 4, ground) * fadeAt(x, y, seat, film);
      if (y % ROWS === 0) yield;
    }
    const [W, H] = [Math.floor(w / SHRUNK), Math.floor(h / SHRUNK)];
    function* strength(gain) {
      const cells = new Float32Array(W * H);
      for (let y = 0; y < H * SHRUNK; y++) {
        for (let x = 0; x < W * SHRUNK; x++) cells[Math.floor(y / SHRUNK) * W + Math.floor(x / SHRUNK)] += lifted(cover[y * w + x], gain);
        if (y % ROWS === 0) yield;
      }
      const known = cells.sort().slice(-Math.ceil(cells.length * KNOWN_BY));
      return known.reduce((sum, v) => sum + v, 0) / known.length / SHRUNK ** 2;
    }
    let [low, high] = [1, MOST_GAIN];
    if ((yield* strength(low)) >= seat.least) return low;
    for (let i = 0; i < 6; i++) {
      const middle = (low + high) / 2;
      if ((yield* strength(middle)) < seat.least) low = middle;
      else high = middle;
    }
    return high;
  }

  /** Light becomes brighter and ink darker, each in its own colour: the whole colour moves away from the ground until
   *  the first of its three is at the end of what a screen has. */
  function* strengthen(data, gain, film, ground) {
    const row = film.width * film.columns * 4;
    for (let i = 0; i < data.length; i += 4) {
      const cover = coverOf(data, i, ground);
      if (cover > FAINT[0]) {
        const more = lifted(cover, gain) / cover;
        for (let j = 0; j < 3; j++) data[i + j] = ground[j] + (data[i + j] - ground[j]) * more;
      }
      if (i % row === 0) yield;
    }
  }

  /** Fades her out at the edges and gives every point its cover; the colour is what is left to say. `data`: the whole
   *  sheet, `ground`: the colour she stands on, 0 to 255. */
  function* offTheGround(data, seat, film, ground) {
    const { width: w, height: h, columns } = film;
    if (seat.gain) brighten(data, seat.gain, ground);
    if (seat.least) yield* strengthen(data, yield* gainFor(data, seat, film, ground), film, ground);
    const shape = yield* silhouette(data, seat, film, ground);
    const row = w * columns * 4;
    for (let i = 0; i < data.length; i += 4) {
      const [x, y] = [((i / 4) % (w * columns)) % w, Math.floor(i / 4 / (w * columns)) % h];
      const cover = shape[y * w + x];
      const fade = fadeAt(x, y, seat, film);
      for (let j = 0; j < 3; j++) data[i + j] = cover ? ground[j] + ((data[i + j] - ground[j]) * fade) / cover : ground[j];
      data[i + 3] = Math.round(cover * 255);
      if (i % row === 0) yield;
    }
  }

  /** She has no form for the day: on paper she stands in an oval of her own night, and all of it stays. */
  function* inHerNight(data, seat, film) {
    const { width: w, height: h, columns } = film;
    const row = w * columns * 4;
    for (let i = 0; i < data.length; i += 4) {
      const [x, y] = [((i / 4) % (w * columns)) % w, Math.floor(i / 4 / (w * columns)) % h];
      data[i + 3] = Math.round(255 * smooth(0.02, 0.3, fadeAt(x, y, seat, film)));
      if (i % row === 0) yield;
    }
  }

  /**
   * One whole film. `play(second)` brings her to a second of her waking, a picture after the other; `paint(place)`
   * paints her there and answers the canvas she is on; `sheet` is the canvas of the film. `apart`: see `inHerNight`.
   */
  function* take({ seat, film, sheet, ground, play, paint, canvas, apart = false }) {
    const x = sheet.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high';
    const at = placeOf(seat, film);
    const large = canvas(at.W, at.H);
    const l = large.getContext('2d');
    for (let i = 0; i < film.moments; i++) {
      yield* play(secondOf(i, seat, film));
      l.clearRect(0, 0, at.W, at.H);
      l.drawImage(paint(at), 0, 0);
      const [left, top] = [(i % film.columns) * film.width, Math.floor(i / film.columns) * film.height];
      x.drawImage(large, 0, 0, at.W, at.H, left, top, film.width, film.height);
      yield;
    }
    // out of the canvas and back row by row of moments: all of it at once takes longer than anybody may wait
    const data = new Uint8ClampedArray(sheet.width * sheet.height * 4);
    const row = sheet.width * film.height * 4;
    for (let y = 0; y < sheet.height; y += film.height) {
      yield;
      data.set(x.getImageData(0, y, sheet.width, film.height).data, (y / film.height) * row);
    }
    yield* apart ? inHerNight(data, seat, film) : offTheGround(data, seat, film, ground());
    for (let y = 0; y < sheet.height; y += film.height) {
      const from = (y / film.height) * row;
      x.putImageData(new ImageData(data.subarray(from, from + row), sheet.width, film.height), 0, y);
      yield;
    }
  }

  window.FilmKit = { secondOf, heldAt, placeOf, offTheGround, inHerNight, take, whole, QUALITY };
})();
