// What goes on in her: breath, the turning of her head and what hangs from it, gaze, lids, lips, and how her voice and
// the person's run through her. The signals of the page go in (public/athenas/signal.js says what each of them is),
// numbers for the shaders come out. Nothing here knows what she is made of.
(function () {
  'use strict';
  const { min, max, abs, exp, sin, cos, PI } = Math;
  const { clamp, mix, smooth } = window.Matter.own;

  const PARTS = ['mind', 'eyes', 'voice', 'tone', 'hear', 'draw'];
  /** Steps of the wave that her voice, or the person's, sends through her. */
  const WAVE = 33;

  /** A head that was turned, bowed and tilted by so many degrees, as nine numbers. */
  function turned(out, yaw, pitch, roll) {
    const [a, b, c] = [yaw, pitch, roll].map((v) => (v * PI) / 180);
    const [ca, sa, cb, sb, cc, sc] = [cos(a), sin(a), cos(b), sin(b), cos(c), sin(c)];
    out.set([cc * ca - sc * sb * sa, sc * ca + cc * sb * sa, -cb * sa], 0);
    out.set([-sc * cb, cc * cb, sb], 3);
    out.set([cc * sa + sc * sb * ca, sc * sa - cc * sb * ca, cb * ca], 6);
  }

  /** Follows a goal like something heavy on a spring: it comes late and swings beyond it a little. */
  const spring = (now, goal, quick, dull, dt) => {
    now.speed += ((goal - now.at) * quick * quick - 2 * dull * quick * now.speed) * dt;
    now.at += now.speed * dt;
  };

  /** Loudness without its quick changes, at one place of the last moments. */
  function even(history, j) {
    let [sum, n] = [0, 0];
    for (let k = -6; k <= 6; k++) {
      if (j + k < 0 || j + k >= history.length) continue;
      const weight = 7 - abs(k);
      sum += history[j + k] * weight;
      n += weight;
    }
    return sum / n;
  }

  /** `taken`: what her picture said (taken.js). `day`: this body is dark on light. */
  function movesOf({ her, busy, lines }, { noise, day }) {
    const now = {
      ...{ head: new Float32Array(9), late: new Float32Array(9) }, // the head, and what hangs from it and comes late
      body: new Float32Array(4), // breath, breath in the head, how far she leans in, how much she may move at all
      sway: new Float32Array(4), // where four slow waves of air are
      jaw: new Float32Array(4), // open, wide, round, pressed
      touch: new Float32Array(4), // where a hand is, and how near
      does: new Float32Array(4), // she speaks, thinks, listens, and her breath
      ...{ voice: new Float32Array(WAVE), heard: new Float32Array(WAVE) }, // how loud, from where it begins outwards
      parts: new Float32Array(6), // what is decided of her while she is being met, in the order of PARTS
      light: new Float32Array(3), // night, dusk, day
      ...{ you: new Float32Array(3), paper: new Float32Array(3) }, // the person's colour, and the ground she stands on
      gaze: new Float32Array(4), // to the side, down, how bright her eyes are, and how high her brows
      lid: new Float32Array(2), // how far each is shut
      ...{ time: 0, wake: 0, breath: 0, glow: 0, free: 1 },
    };
    // by day a head turns less the more lines pass a point of the paper, and its mouth follows the phrase
    const still = day ? min(1, 1.1 / max(0.01, lines)) : 1;
    const phrase = day ? clamp((lines - 0.6) / 0.6) : 0;
    // a head that fills the frame, all of it pieces: the chin takes half of them along
    const heavy = clamp((lines - 2) / 6);
    let inner;

    function reset() {
      inner = { first: true, breaths: 1.1, jaw: [0, 0, 0, 0] };
      for (const k of ['yaw', 'pitch', 'roll']) inner[k] = { at: 0, speed: 0 };
      for (const v of Object.values(now)) if (v instanceof Float32Array) v.fill(0);
      now.sway.set([0.4, 1.9, 3.1, 5.2]);
      Object.assign(now, { time: 0, wake: 0, breath: 0, glow: 0, free: 1 });
    }

    function breathe(s, toward) {
      inner.breaths += s.dt / (mix(5.5, 4.4, s.wake) + 0.8 * noise(now.time * 0.11, 5) - 0.5 * s.voice.on);
      const at = inner.breaths % 1;
      const full = at < 0.42 ? smooth(0, 0.42, at) : 1 - smooth(0.42, 0.95, at);
      now.breath += ((full * 2 - 1) * mix(0.5, 1, now.free) - now.breath) * toward(9);
      now.body[0] = now.breath;
      // the head follows it softly, and nothing of it is there when she is first seen
      now.body[1] += (now.breath - now.body[1]) * (1 - exp(-s.dt * 2.6));
      now.body[2] += (s.hear.on - now.body[2]) * (1 - exp(-s.dt * 2.4));
      now.body[3] = now.free;
    }

    /** A turned head wakes looking at whoever is there and then turns to its side; a bowed one comes up from lower, a
     *  lifted one is lifted last. */
    function turnHead({ dt, head, hear, wake }) {
      const comes = day ? 0 : 1 - smooth(0.66, 1, wake);
      const lower = her.pitch > 0 ? 9 : her.pitch < 0 ? 15 : 0;
      const far = 0.875 * still;
      const yaw = head.yaw * far - her.yaw * 15 * comes;
      const pitch = (head.pitch - hear.on * 0.8) * far - lower * comes;
      const roll = head.roll * far;
      const slow = inner.first ? 0 : 0.85 * busy;
      turned(now.head, mix(yaw, inner.yaw.at, slow), mix(pitch, inner.pitch.at, slow), mix(roll, inner.roll.at, slow));
      if (inner.first) [inner.yaw.at, inner.pitch.at, inner.roll.at] = [yaw, pitch, roll];
      spring(inner.yaw, yaw, 4.2, 0.42, dt);
      spring(inner.pitch, pitch, 4.6, 0.45, dt);
      spring(inner.roll, roll, 3.4, 0.4, dt);
      turned(now.late, inner.yaw.at, inner.pitch.at, inner.roll.at);
    }

    function speak({ dt, mouth }) {
      const wide = mouth.wide * (1 - 0.5 * mouth.press);
      const open = mouth.open ** 0.85 * 0.95 * min(1, (0.3 * her.size) / her.mouth.height);
      const goal = [open * (day ? 1 - 0.22 * heavy : 1), wide, mouth.round, mouth.press];
      const toward = inner.first ? 1 : 1 - exp(-dt * mix(6, 3.6, heavy));
      goal.forEach((v, i) => {
        inner.jaw[i] = mix(inner.first ? v : inner.jaw[i], v, toward);
        now.jaw[i] = mix(v, inner.jaw[i], phrase);
      });
    }

    function look({ eyes, brow, voice, think, hear }) {
      const shut = (v) => clamp(v - 0.1 * max(0, brow) * (1 - v));
      now.lid.set([shut(eyes.left), shut(eyes.right)]);
      const bright = 0.22 * voice.beat + 0.18 * think + 0.1 * hear.on;
      now.gaze.set([eyes.x * 0.42, -eyes.y * 0.26, bright, brow]);
    }

    function hear({ voice, hear: ear }) {
      for (let i = 0; i < WAVE; i++) {
        const j = min(61, (i * 1.35) | 0);
        const loud = (1 - exp(-1.6 * even(voice.hist, j))) * exp(-i / 15) * smooth(-2, 5, i);
        now.voice[i] = (1 - 0.5 * busy) * loud + 0.06 * voice.on * exp(-i / 10);
        const near = (ear.hist[j] + ear.hist[j + 1] + ear.hist[j + 2] + ear.hist[max(0, j - 1)]) / 4;
        now.heard[i] = (0.22 * ear.on + 0.8 * near) * exp(-i / 13);
      }
    }

    function step(s) {
      const toward = (quick) => (inner.first ? 1 : 1 - exp(-s.dt * quick));
      now.time += s.dt;
      now.wake = s.wake;
      now.free += ((s.calm ? 0 : 1) - now.free) * toward(2);
      breathe(s, toward);
      turnHead(s);
      for (let i = 0; i < 4; i++) {
        const wind = [0.42, 0.23, 0.37, 0.19][i] + 0.15 * noise(now.time * 0.12, 21 + i);
        now.sway[i] += s.dt * wind * (1 + 0.5 * s.voice.on);
      }
      speak(s);
      look(s);
      hear(s);
      now.touch.set([s.touch.x, s.touch.y, s.touch.on * now.free, 0]);
      now.does.set([s.voice.on, s.think, s.hear.on, now.breath]);
      PARTS.forEach((part, i) => (now.parts[i] = s.parts[part]));
      now.light.set([s.light.night, s.light.dusk, s.light.day]);
      now.you.set(s.col.you);
      now.paper.set(s.col.bg);
      now.glow += (max(s.voice.loud, s.hear.loud * 0.8) - now.glow) * (1 - exp(-s.dt * 12));
      inner.first = false;
    }

    reset();
    return { now, step, reset };
  }

  Object.assign(window.Matter.own, { movesOf });
})();
