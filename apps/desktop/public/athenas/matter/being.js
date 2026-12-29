// A body out of a package that holds a picture and numbers (ADR 0192). `Matter.being` turns a manifest and the
// bytes of its picture into a being as docs/concepts/athenas/CONTRACT.md has it, so the page treats it like any other.
// It is the only door into this folder. `files` are the scripts it needs, in the order in which they run; `making` are
// those that find eyes, mouth and pieces in a new picture and write the package, needed by nobody who only looks.
//
//   for (const file of Matter.files) await run('matter/' + file);
//   const her = Matter.being(manifest, bytes);       // { w, h, lights, only, face, eyes, mouth, make }
//
// The manifest was checked by whoever kept the package. Nothing in it is an address, a name of a file or a program,
// and nothing is made of its words: they do not come in here at all.
(function () {
  'use strict';

  const files = [
    'numbers.js', 'picture.js', 'embers.js', 'measures.js', 'relief.js', 'taken.js', // what her picture says
    'moves.js', 'shader.js', 'sparks.js', 'eyes.js', 'heart.js', 'head.js', 'body.js', // how she lives and is drawn
  ];
  const making = ['why', 'shapes', 'fits', 'second', 'lids', 'iris', 'face', 'archive', 'write'].map((name) => `making/${name}.js`);
  const MATTERS = ['embers'];

  function being(manifest, bytes) {
    if (!MATTERS.includes(manifest.matter)) throw new Error('She is made of something this version does not have.');
    const { measuresOf, bodyOf } = window.Matter.own;
    const { eyesX, mouthX, line, size, seam } = measuresOf(manifest);
    const eyes = manifest.places.eyes.map(({ iris, x, shut, rim }) => {
      return [iris[0], iris[1], (x[1] - x[0]) / 2, Math.max(4, (shut[4] - rim[4]) / 2)];
    });
    return {
      w: manifest.width,
      h: manifest.height,
      // without a form for the day she has one light, and the page gives her a window of it
      lights: manifest.day ? ['night', 'dusk', 'day'] : ['night', 'dusk'],
      only: manifest.day ? { night: [], day: [] } : { night: [] },
      face: [(eyesX + mouthX) / 2, line + 0.25 * size, size * 1.05],
      eyes,
      mouth: [mouthX, seam],
      make: (gl, env) => bodyOf(gl, env, manifest, bytes),
    };
  }

  /** `own`: what the files of this folder share with each other, and nobody else needs. */
  window.Matter = { files, making, being, own: {} };
})();
