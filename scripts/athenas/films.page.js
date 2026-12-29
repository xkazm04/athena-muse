// The part of films.mjs that runs inside the bench page (docs/concepts/athenas/bench.html): it plays a being
// waking up on the bench. How a film is taken stands in public/athenas/matter/film.js, because the window takes
// films too. A plain script, because the bench is one.
(function () {
  "use strict";

  const { secondOf, heldAt, placeOf, offTheGround, whole, QUALITY } = window.FilmKit;

  function canvas(width, height) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    return c;
  }

  function* play(second, seat) {
    const B = window.BENCH;
    for (let t = B.time; t < second; ) {
      t = Math.min(second, t + 1 / 60);
      B.sig.set({ force: heldAt(t, seat) });
      B.forward(t);
      yield;
    }
  }

  function paint(at) {
    window.BENCH.paint(at);
    return document.querySelector("#gl");
  }

  /** The colour she stands on in this light, 0 to 255. */
  const groundNow = () => window.BENCH.sig.s.col.bg.map((v) => v * 255);

  async function begin(form, light) {
    const B = window.BENCH;
    await B.light(light);
    await B.open(form);
    B.reset("wake");
  }

  /** One film, as WebP. */
  async function take(form, seat, light, film) {
    await begin(form, light);
    const sheet = canvas(film.width * film.columns, film.height * Math.ceil(film.moments / film.columns));
    whole(window.FilmKit.take({ seat, film, sheet, ground: groundNow, play: (second) => play(second, seat), paint, canvas }));
    return sheet.toDataURL("image/webp", QUALITY);
  }

  /** The row asleep and awake, at the size of a film and as small as it stands on the page. */
  async function look(who, seats, light, film) {
    const small = 104 / film.width;
    const row = canvas(film.width * who.length, film.height * 2 + Math.round(film.height * small) + 20);
    const x = row.getContext("2d");
    x.imageSmoothingQuality = "high";
    for (const [i, form] of who.entries()) {
      const seat = seats[form];
      await begin(form, light);
      if (!i) {
        x.fillStyle = `rgb(${groundNow().map(Math.round)})`;
        x.fillRect(0, 0, row.width, row.height);
      }
      for (const [j, moment] of [film.rest, film.moments - 1].entries()) {
        const one = canvas(film.width, film.height);
        const o = one.getContext("2d", { willReadFrequently: true });
        o.imageSmoothingQuality = "high";
        whole(play(secondOf(moment, seat, film), seat));
        o.drawImage(paint(placeOf(seat, film)), 0, 0, film.width, film.height);
        const picture = o.getImageData(0, 0, film.width, film.height);
        whole(offTheGround(picture.data, seat, { ...film, columns: 1 }, groundNow()));
        o.putImageData(picture, 0, 0);
        x.drawImage(one, i * film.width, j * film.height);
        if (!j) x.drawImage(one, 20 + i * 110, film.height * 2 + 10, 104, film.height * small);
      }
    }
    return row.toDataURL("image/png");
  }

  window.FILMS = { take, look };
})();
