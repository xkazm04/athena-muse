// The measures of a face, out of the places in the manifest and of what was chosen for it: how large the head is, where its
// middle lies, which way it looks. Everything here that is a length is in points of the picture.
(function () {
  'use strict';
  const { min, max, hypot, sqrt } = Math;
  const { clamp, mix, through, halves } = window.Matter.own;

  /** Which way a pose takes the face: to the right edge of the picture, and down. */
  const POSE = { front: [0, 0], turned_left: [-1, 0], turned_right: [1, 0], looking_down: [0, 1], looking_up: [0, -1] };
  /** What the eyes can be. The number is the one the shaders know them by. */
  const EYES = { iris: 0, slit: 1, lids: 2, glow: 3 };
  /** Of somebody who does not say how they were made. */
  const PLAIN = { pose: 'front', crop: 'bust', face: 'matter', eyes: 'iris', heart: 'chest' };

  function measuresOf({ width: w, height: h, places, made: said }) {
    const { eyes, mouth, chin, heart, crown } = places;
    const made = { ...PLAIN, ...said };
    const [left, right] = eyes.map((eye) => eye.iris);
    const [yaw, pitch] = POSE[made.pose] ?? POSE.front;
    const line = (left[1] + right[1]) / 2;
    // from the eyes to the chin, but never less than the breadth of the eyes asks for: a bowed or a lifted face is
    // short, and its head is not small
    const size = max(chin[1] - line, (right[0] - left[0]) * 1.15);
    const eyesX = (left[0] + right[0]) / 2;
    const mouthX = (mouth.x[0] + mouth.x[1]) / 2;
    // a turned face lies to one side of the ball it sits on
    const face = [(eyesX + mouthX) / 2 - yaw * 0.3 * size, line + (0.22 - 0.24 * pitch) * size];
    return {
      ...{ w, h, made, eyes, mouth, chin, heart, crown },
      ...{ yaw, pitch, line, size, eyesX, mouthX, face },
      seam: mouth.seam[4],
      eyesAre: EYES[made.eyes] ?? EYES.iris,
      heartless: made.heart === 'none',
      /** Where the head turns. */
      neck: [mix(chin[0], face[0], 0.5), chin[1] + 0.12 * size],
      /** How far it is from the heart to the top of the head and a little beyond. */
      reach: hypot(heart[0] - crown[0], heart[1] - crown[1]) * 1.12,
      /** Half way between the lids of each eye: their lines are told from here. */
      lidsY: eyes.map((eye) => (eye.rim[4] + eye.shut[4]) / 2),
    };
  }

  /** The lines of the face for the shaders, one row each: the two eyes (crease, upper lid, lower lid), the lips
   *  (their line, how far the lower one goes, how far the upper), and how far the chin sinks, by the depth. */
  const COLUMNS = 64;
  const ROWS = 4;
  function foldsOf({ eyes, mouth, seam, lidsY }) {
    const folds = new Float32Array(COLUMNS * ROWS * 4);
    const put = (row, i, ...values) => folds.set(values, (row * COLUMNS + i) * 4);
    for (let i = 0; i < COLUMNS; i++) {
      const u = i / (COLUMNS - 1);
      eyes.forEach((eye, k) => {
        const crease = through(eye.crease, u);
        const shut = max(crease + 4, through(eye.shut, u));
        const rim = clamp(through(eye.rim, u), crease + 1, shut - 1);
        put(k, i, crease - lidsY[k], rim - lidsY[k], shut - lidsY[k]);
      });
      const line = through(mouth.seam, u);
      const q = (mix(mouth.x[0], mouth.x[1], u) - mouth.open[0]) / (mouth.open[1] - mouth.open[0]);
      const opens = q > 0 && q < 1;
      const [top, bottom] = opens ? [through(mouth.top, q), through(mouth.bottom, q)] : [line, line];
      const ends = opens ? sqrt(min(1, min(q, 1 - q) * 9)) : 0;
      put(2, i, line - seam, max(0, bottom - line) * ends, clamp(line - top, 0, 0.3 * mouth.height) * ends);
      put(3, i, max(0, through(mouth.fall, u)));
    }
    return { w: COLUMNS, h: ROWS, data: halves(folds) };
  }

  Object.assign(window.Matter.own, { POSE, EYES, measuresOf, foldsOf });
})();
