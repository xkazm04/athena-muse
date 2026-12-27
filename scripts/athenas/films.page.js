// The part of films.mjs that runs inside the bench page (docs/concepts/athenas/bench.html): it plays a being
// waking up, paints each moment, and packs them into one picture. A plain script, because the bench is one.
(function () {
  "use strict";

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

  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  function canvas(width, height) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    return c;
  }

  // ---------- playing her ----------

  /** The second of waking that a moment of the film shows: up to the rest, and then until she is awake. */
  function secondOf(i, seat, film) {
    if (i <= film.rest) return seat.from + ((seat.rest - seat.from) * i) / film.rest;
    return seat.rest + (AWAKE * (i - film.rest)) / (film.moments - 1 - film.rest);
  }

  /** Her eyes stay shut until all of her is there, longer than on the stage; then they open, on you. */
  function hold(second, seat) {
    const since = second - seat.rest;
    const lid = 1 - smooth(0.04, OPENS, since);
    const pitch = BOWED + (LIFTED - BOWED) * smooth(0, AWAKE * 0.9, since);
    window.BENCH.sig.set({ force: { eyes: { left: lid, right: lid, x: 0, y: 0 }, head: { yaw: 0, pitch, roll: 0 } } });
  }

  function playTo(second, seat) {
    const B = window.BENCH;
    for (let t = B.time; t < second; ) {
      t = Math.min(second, t + 1 / 60);
      hold(t, seat);
      B.forward(t);
    }
  }

  /** Where her picture goes so that eyes, size and middle come out as the table says. */
  function placeOf(seat, film) {
    const k = ((FACE * (seat.size ?? 1)) / (seat.chin - seat.eyes)) * LARGER;
    const left = (film.width * LARGER) / 2 - seat.x * k;
    const top = (EYES + (seat.down ?? 0)) * LARGER - seat.eyes * k;
    return { W: film.width * LARGER, H: film.height * LARGER, dpr: 1, to: [left, top, k], line: -1 };
  }

  async function begin(form, light) {
    const B = window.BENCH;
    await B.light(light);
    await B.open(form);
    B.reset("wake");
  }

  /** Paints one moment into a place of the sheet. */
  function paint(seat, film, second, sheet, x, y) {
    playTo(second, seat);
    window.BENCH.paint(placeOf(seat, film));
    const large = canvas(film.width * LARGER, film.height * LARGER);
    large.getContext("2d").drawImage(document.querySelector("#gl"), 0, 0);
    sheet.drawImage(large, 0, 0, large.width, large.height, x, y, film.width, film.height);
  }

  // ---------- taking her off her ground ----------

  /** The colour she stands on in this light, 0 to 255. */
  const groundNow = () => window.BENCH.sig.s.col.bg.map((v) => v * 255);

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
  function along(field, film, dx, dy, reach, f) {
    const { width: w, height: h } = film;
    const out = new Float32Array(field.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        out[y * w + x] = f((d) => {
          const [u, v] = [Math.min(w - 1, Math.max(0, x + d * dx)), Math.min(h - 1, Math.max(0, y + d * dy))];
          return field[v * w + u];
        }, reach);
      }
    return out;
  }
  const both = (field, film, reach, f) => along(along(field, film, 1, 0, reach, f), film, 0, 1, reach, f);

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
  function silhouette(data, seat, film, ground) {
    const { width: w, height: h, columns } = film;
    const most = new Float32Array(w * h);
    for (let i = 0; i < data.length; i += 4) {
      const [x, y] = [(i / 4) % (w * columns) % w, Math.floor(i / 4 / (w * columns)) % h];
      const place = y * w + x;
      most[place] = Math.max(most[place], coverOf(data, i, ground) * fadeAt(x, y, seat, film));
    }
    const around = both(both(most, film, 8, largest), film, 8, softened);
    return most.map((cover, i) => Math.min(1, Math.ceil(Math.max(cover, smooth(0.01, 0.1, around[i])) * STEPS - 0.02) / STEPS));
  }

  /** Thin lines of light lose some of it when they are made small. Whoever has nothing else gets it back. */
  function brighten(data, gain, ground) {
    for (let i = 0; i < data.length; i += 4)
      for (let j = 0; j < 3; j++) if (data[i + j] > ground[j]) data[i + j] = ground[j] + (data[i + j] - ground[j]) * gain;
  }

  /** Fades her out at the edges and gives every point its cover; the colour is what is left to say. */
  function offTheGround(data, seat, film, ground) {
    const { width: w, height: h, columns } = film;
    if (seat.gain) brighten(data, seat.gain, ground);
    const shape = silhouette(data, seat, film, ground);
    for (let i = 0; i < data.length; i += 4) {
      const [x, y] = [(i / 4) % (w * columns) % w, Math.floor(i / 4 / (w * columns)) % h];
      const cover = shape[y * w + x];
      const fade = fadeAt(x, y, seat, film);
      for (let j = 0; j < 3; j++) data[i + j] = cover ? ground[j] + ((data[i + j] - ground[j]) * fade) / cover : ground[j];
      data[i + 3] = Math.round(cover * 255);
    }
  }

  // ---------- what films.mjs calls ----------

  /** One film, as WebP. */
  async function take(form, seat, light, film) {
    await begin(form, light);
    const rows = Math.ceil(film.moments / film.columns);
    const sheet = canvas(film.width * film.columns, film.height * rows);
    const x = sheet.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingQuality = "high";
    for (let i = 0; i < film.moments; i++)
      paint(seat, film, secondOf(i, seat, film), x, (i % film.columns) * film.width, Math.floor(i / film.columns) * film.height);
    const picture = x.getImageData(0, 0, sheet.width, sheet.height);
    offTheGround(picture.data, seat, film, groundNow());
    x.putImageData(picture, 0, 0);
    return sheet.toDataURL("image/webp", QUALITY);
  }

  /** The row asleep and awake, at the size of a film and as small as it stands on the page. */
  async function look(who, seats, light, film) {
    const small = 104 / film.width;
    const row = canvas(film.width * who.length, film.height * 2 + Math.round(film.height * small) + 20);
    const x = row.getContext("2d");
    x.imageSmoothingQuality = "high";
    for (const [i, form] of who.entries()) {
      await begin(form, light);
      if (!i) {
        x.fillStyle = `rgb(${groundNow().map(Math.round)})`;
        x.fillRect(0, 0, row.width, row.height);
      }
      for (const [j, moment] of [film.rest, film.moments - 1].entries()) {
        const one = canvas(film.width, film.height);
        const o = one.getContext("2d", { willReadFrequently: true });
        o.imageSmoothingQuality = "high";
        paint(seats[form], film, secondOf(moment, seats[form], film), o, 0, 0);
        const picture = o.getImageData(0, 0, film.width, film.height);
        offTheGround(picture.data, seats[form], { ...film, columns: 1 }, groundNow());
        o.putImageData(picture, 0, 0);
        x.drawImage(one, i * film.width, j * film.height);
        if (!j) x.drawImage(one, 20 + i * 110, film.height * 2 + 10, 104, film.height * small);
      }
    }
    return row.toDataURL("image/png");
  }

  window.FILMS = { take, look };
})();
