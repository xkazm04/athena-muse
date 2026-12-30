// A picture as numbers: { w, h, data } with four bytes a point, and how bright each point of it looks.
(function () {
  'use strict';
  const { max } = Math;

  /** How much light a value of 0 to 255 stands for, 0 to 1. */
  const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
    const c = i / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  /** What counts as light, of what `lightOf` says: below it a point belongs to the dark ground. */
  const LIT = 0.12;

  const typeOf = (bytes) => (bytes[0] === 0x89 ? 'image/png' : 'image/webp');

  /** The bytes of a picture, opened. */
  async function opened(bytes, type = typeOf(bytes)) {
    const picture = await createImageBitmap(new Blob([bytes], { type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const canvas = new OffscreenCanvas(picture.width, picture.height);
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    pen.drawImage(picture, 0, 0);
    picture.close();
    const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
    return { w: canvas.width, h: canvas.height, data };
  }

  /** How bright every point looks, 0 to 1: as the eye counts it, and a deep red or blue counts for more than there. */
  function* lightOf({ w, h, data }) {
    const light = new Float32Array(w * h);
    for (let i = 0, o = 0; i < light.length; i++, o += 4) {
      const [r, g, b] = [data[o], data[o + 1], data[o + 2]];
      light[i] = max(r * 0.5 + g * 0.4 + b * 0.1, r * 0.3 + g * 0.59 + b * 0.11) / 255;
      if (i % w === 0) yield;
    }
    return light;
  }

  /** Where there is light at all: 1, else 0. */
  function* litOf(light, w) {
    const lit = new Float32Array(light.length);
    for (let i = 0; i < light.length; i++) {
      if (light[i] > LIT) lit[i] = 1;
      if (i % w === 0) yield;
    }
    return lit;
  }

  /** The brightest of the three colours of a point. */
  const brightest = (data, o) => max(data[o], data[o + 1], data[o + 2]);

  Object.assign(window.Matter.own, { LINEAR, LIT, opened, lightOf, litOf, brightest });
})();
