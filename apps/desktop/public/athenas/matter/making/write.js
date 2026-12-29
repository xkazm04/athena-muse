// Making somebody out of a picture, in the two steps a person sees: `fits` says of each picture of a round whether it can
// come alive, and `write` makes a package out of the one that was kept and its second picture. Both work in small
// steps beside whatever the page does, both can be given up (`signal`), and both say with `Unfit` why one cannot live
// (why.js). Everything happens in the window: no picture leaves it here.
//
//   await Matter.make.fits(bytes, { signal });                       // or throws Unfit: bright, edge, surface, …
//   const { zip, manifest, look, mute } = await Matter.make.write({ first, second, made, seed, hues, signal });
(function () {
  'use strict';
  const { min, max, abs, round } = Math;
  const { clamp, calmly, opened, fitsOf, faceOf, zipped, Unfit } = window.Matter.own;

  /** The longest side a picture is worked on with, and that of a package. A larger one is drawn smaller. */
  const MOST = 2048;
  const QUALITY = 0.95;
  /** Two pictures of the same being may differ in their size, but not in their shape: a share of it. */
  const SHAPE = 0.02;

  const cleanCanvas = (w, h) => new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });

  /** A picture from anywhere as numbers, on black, no larger than `MOST`, or of the size that is asked for. */
  async function pictureOf(bytes, of, size) {
    const picture = await createImageBitmap(new Blob([bytes])).catch(() => {
      throw new Unfit('unread', of);
    });
    const { width, height } = picture;
    if (size && abs((width / height) * (size.h / size.w) - 1) > SHAPE) throw new Unfit('other', of);
    const less = min(1, MOST / max(width, height));
    const [w, h] = size ? [size.w, size.h] : [round(width * less), round(height * less)];
    const pen = cleanCanvas(w, h);
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, w, h);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, 0, 0, w, h);
    picture.close();
    return { w, h, data: pen.getImageData(0, 0, w, h).data };
  }

  /** The frame she is in, cut out of the picture, black where it reaches beyond it. */
  async function cutOut({ w, h, data }, frame) {
    const whole = cleanCanvas(w, h);
    whole.putImageData(new ImageData(data, w, h), 0, 0);
    const cut = cleanCanvas(frame.w, frame.h);
    cut.fillStyle = '#000';
    cut.fillRect(0, 0, frame.w, frame.h);
    cut.drawImage(whole.canvas, -frame.x, -frame.y);
    const blob = await cut.canvas.convertToBlob({ type: 'image/webp', quality: QUALITY });
    return new Uint8Array(await blob.arrayBuffer());
  }

  /** The places as they lie in the frame, to a tenth of a point and inside of what a manifest may say. */
  function moved({ eyes, mouth, chin, crown, heart }, frame) {
    const tenth = (v) => round(v * 10) / 10;
    const X = (v) => tenth(clamp(v - frame.x, 0, frame.w));
    const Y = (v) => tenth(clamp(v - frame.y, -0.1 * frame.h, 1.1 * frame.h));
    const place = ([x, y]) => [X(x), Y(y)];
    const { x, seam, open, top, bottom, fall, end, height } = mouth;
    return {
      eyes: eyes.map((eye) => ({
        ...{ x: eye.x.map(X), crease: eye.crease.map(Y), rim: eye.rim.map(Y), shut: eye.shut.map(Y) },
        iris: [...place(eye.iris), tenth(clamp(eye.iris[2], 2, frame.w * 0.2))],
      })),
      mouth: {
        ...{ x: x.map(X), seam: seam.map(Y), open: open.map(X), top: top.map(Y), bottom: bottom.map(Y) },
        ...{ fall: fall.map((v) => tenth(clamp(v, 0, frame.h * 0.3))), end: Y(end) },
        height: tenth(clamp(height, 1, frame.h * 0.3)),
      },
      ...{ chin: place(chin), crown: place(crown) },
      heart: place([heart[0], min(heart[1], frame.y + frame.h)]), // a head alone ends soon below the chin
    };
  }

  /** Eyes, mouth and chin where a face has them, or nobody will take the package (src/athena/athenas/manifest.py). */
  function isFace({ eyes, mouth, chin, crown }, { w, h }) {
    const [left, right] = eyes.map((eye) => eye.iris);
    const line = (left[1] + right[1]) / 2;
    const wide = [...eyes.map((eye) => eye.x), mouth.x, mouth.open].every(([a, b]) => b - a >= w * 0.015);
    const deep = chin[1] - line >= h * 0.06 && mouth.end > mouth.seam[4] && crown[1] < line;
    return wide && deep && left[0] < right[0];
  }

  async function fits(bytes, { signal } = {}) {
    return calmly(fitsOf(await pictureOf(bytes, 'first')), { signal });
  }

  /**
   * first, second: the bytes of the two pictures. made: how she was made, as `AthenaMade` of the contract has it.
   * hues: the light behind the app while she is worn (src/lumen/athenas/light.ts takes it out of the picture).
   * Whoever keeps her gives the number, the name and the line; here they stand empty.
   */
  async function write({ first, second, made, seed = 7, hues, signal }) {
    const one = await pictureOf(first, 'first');
    const frame = await calmly(fitsOf(one), { signal });
    const two = await pictureOf(second, 'second', one);
    const { places: found, mute } = await calmly(faceOf(one, two, made), { signal });
    const places = moved(found, frame);
    if (!isFace(places, frame)) throw new Unfit('face');
    const look = await cutOut(one, frame);
    const manifest = {
      ...{ format: 'athena-package/1', id: `x-${'0'.repeat(12)}`, name: '', line: '', seed, day: true },
      ...{ width: frame.w, height: frame.h, places, matter: made.matter, made },
      ...(hues && { hues }),
    };
    const zip = zipped({ 'manifest.json': new TextEncoder().encode(JSON.stringify(manifest)), 'look.webp': look });
    return { zip, manifest, look, mute };
  }

  Object.assign(window.Matter.make, { fits, write });
})();
