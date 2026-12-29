// Her body: what her picture said, what goes on in her and what she is drawn with, put together as one being of
// docs/concepts/athenas/CONTRACT.md: step, draw, reset, where, free.
(function () {
  'use strict';
  const { min } = Math;
  const { mix, takenOf, movesOf, headOf, sparksOf, eyesOf, heartOf, shineOf, headOfHers, valueAt, foldsOf } = window.Matter.own;

  /** Programs and textures of one body, and everything a program may want to know of her. */
  function deskOf(gl, Kit, taken, now, { day }) {
    const { her, relief, lean, hue, irisHue, sun } = taken;
    const { mouth, eyes, lidsY, heart, face, neck, size, seam } = her;
    const [programs, textures, nets, buffers] = [[], [], [], []];
    const head = headOf(Kit);
    const texture = (picture) => {
      textures.push(Kit.texture(gl, picture));
      return textures.at(-1);
    };
    const shared = {
      uRelief: texture({ w: relief.w, h: relief.h, as: 'rgba16f', data: window.Matter.own.halves(relief.data) }),
      uFolds: texture({ ...taken.folds, as: 'rgba16f' }),
      uLean: texture(lean),
    };
    const eyeAt = eyes.flatMap(({ x }, k) => [x[0], x[1], lidsY[k], 0]);
    const irisAt = eyes.flatMap(({ iris }) => [...iris, 0]);
    /** A net of its own for what is not a point or a square. */
    const bare = gl.createVertexArray();
    nets.push(bare);

    /** Where she sleeps: below her heart, or where it would be, and always inside the frame. The stage lays it on its
     *  line, so src/lumen/athenas/place.ts knows how far below her heart the heap lies. */
    const bedOf = ({ H, to }) => min(heart[1], (H - to[1]) / to[2] - 0.6 * size);

    /** What stays the same for as long as she is there. */
    function tellFixed(u) {
      gl.uniform2f(u.uSize, her.w, her.h);
      gl.uniform2fv(u.uFace, face);
      gl.uniform2fv(u.uNeck, neck);
      gl.uniform2fv(u.uHeart, heart);
      gl.uniform4f(u.uMouth, mouth.x[0], mouth.x[1], seam, mouth.end);
      gl.uniform4fv(u.uEye, eyeAt);
      gl.uniform4fv(u.uIris, irisAt);
      gl.uniform2f(u.uLooks, her.yaw, her.pitch);
      gl.uniform1f(u.uHer, size);
      gl.uniform1i(u.uEyes, her.eyesAre);
      gl.uniform3fv(u.uHue, hue);
      gl.uniform3fv(u.uIrisHue, irisHue);
      gl.uniform4fv(u.uSun, sun);
      gl.uniform1f(u.uDay, day ? 1 : 0);
    }

    function tellNow(u) {
      gl.uniformMatrix3fv(u.uHead, false, now.head);
      gl.uniformMatrix3fv(u.uLate, false, now.late);
      const fours = { uBody: now.body, uSway: now.sway, uJaw: now.jaw, uTouch: now.touch, uDoes: now.does, uGaze: now.gaze };
      for (const [name, values] of Object.entries(fours)) gl.uniform4fv(u[name], values);
      gl.uniform3fv(u.uYou, now.you);
      gl.uniform3fv(u.uPaper, now.paper);
      gl.uniform3fv(u.uLight, now.light);
      gl.uniform2fv(u.uLid, now.lid);
      gl.uniform1f(u.uTime, now.time);
      gl.uniform1f(u.uWake, now.wake);
      gl.uniform1f(u.uFree, now.free);
      gl.uniform1fv(u.uVoice, now.voice);
      gl.uniform1fv(u.uHeard, now.heard);
      gl.uniform1fv(u.uParts, now.parts);
      gl.uniform1i(u.uWhole, now.parts.every((part) => part > 0.999) ? 1 : 0);
      gl.uniform1f(u.uBeat, shineOf(her, now));
    }

    return {
      ...{ gl, texture, bedOf },
      program(place, looks, name) {
        programs.push(Kit.program(gl, head + place, head + looks, name));
        return programs.at(-1);
      },
      net(corners) {
        const net = gl.createVertexArray();
        const buffer = gl.createBuffer();
        gl.bindVertexArray(net);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, corners, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        nets.push(net);
        buffers.push(buffer);
        return net;
      },
      /** Puts a program to use and tells it everything about her. Answers its places for more. */
      wear(program, view) {
        const { u } = program;
        gl.useProgram(program.p);
        Kit.place(gl, u, view);
        Object.entries(shared).forEach(([name, picture], unit) => u[name] && Kit.bind(gl, u, name, unit, picture));
        tellFixed(u);
        tellNow(u);
        gl.uniform1f(u.uScale, view.to[2]);
        gl.uniform2f(u.uBed, heart[0], bedOf(view));
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(bare);
        return u;
      },
      /** A texture that only one program has. */
      bind: (u, name, picture) => Kit.bind(gl, u, name, Object.keys(shared).length, picture),
      free() {
        Kit.drop(gl, ...textures);
        for (const { p } of programs) gl.deleteProgram(p);
        for (const net of nets) gl.deleteVertexArray(net);
        for (const buffer of buffers) gl.deleteBuffer(buffer);
      },
    };
  }

  /** Where a place of her is now, as her head turns: for whoever points at it. */
  function whereOf({ her, relief }, now) {
    const { eyesX, mouthX, seam, line, heart, crown, neck, size } = her;
    const places = { mouth: [mouthX, seam], eyes: [eyesX, line], heart, crown };
    return (name) => {
      const at = places[name];
      if (!at) return null;
      const m = now.head;
      if (!m[0]) return at.slice();
      const [x, y, z] = [at[0] - neck[0], at[1] - neck[1], valueAt(relief, ...at, 0) * size];
      const head = valueAt(relief, ...at, 1);
      return [0, 1].map((k) => mix(at[k], neck[k] + m[k] * x + m[k + 3] * y + m[k + 6] * z, head));
    };
  }

  /** env: what the page gives to every being, see the contract. */
  async function bodyOf(gl, env, manifest, bytes) {
    const taken = await takenOf(manifest, bytes, env.random);
    const day = env.look === 'day';
    const { now, step, reset } = movesOf(taken, { noise: env.noise, day });
    const desk = deskOf(gl, env.Kit, taken, now, { day });
    let layers;
    try {
      const { made } = taken.her;
      const [head, heart] = [made.face === 'plane' && headOfHers(desk, taken), made.heart !== 'none' && heartOf(desk, taken, { day })];
      layers = [head, sparksOf(desk, taken), eyesOf(desk, taken), heart];
    } catch (e) {
      desk.free();
      throw e;
    }
    now.detail = 0;
    return {
      n: taken.count,
      reset,
      where: whereOf(taken, now),
      step(s) {
        step(s);
        now.detail = s.detail;
      },
      draw(s, view) {
        const [head, ...rest] = layers;
        if (head && now.detail < 2) head(view, now);
        for (const layer of rest) if (layer) layer(view, now);
        gl.bindVertexArray(null);
      },
      free: desk.free,
    };
  }

  Object.assign(window.Matter.own, { bodyOf });
})();
