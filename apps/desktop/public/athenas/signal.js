// The one definition of what moves her. The host writes this vector once per picture, every being only reads it. See docs/concepts/athenas/CONTRACT.md.
// Nothing in here knows what she looks like, and nothing is random twice: the same seed gives the same blinks.
(function () {
  'use strict';
  const random = seed => { let a = seed | 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  // smooth noise that never visibly repeats, -1..1
  const hash = (i, s) => { let x = Math.imul(i ^ Math.imul(s | 0, 0x9E3779B1), 0x85EBCA6B); x ^= x >>> 13; x = Math.imul(x, 0xC2B2AE35); x ^= x >>> 16; return (x >>> 0) / 2147483648 - 1; };
  const one = (t, s) => { const i = Math.floor(t), f = t - i, u = f * f * f * (f * (f * 6 - 15) + 10); return hash(i, s) * (1 - u) + hash(i + 1, s) * u; };
  const noise = (t, s) => one(t, s) * .62 + one(t * 2.17 + 13.1, s + 7) * .28 + one(t * 4.3 + 5.7, s + 19) * .10;
  const mix = (a, b, x) => a + (b - a) * x, lim = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { x = lim((x - a) / (b - a)); return x * x * (3 - 2 * x); };

  // sounds to mouth shapes: [open, wide, round, press, teeth, how strongly it pulls]. Closures pull hardest, because they are what the eye checks.
  const SH = {}, sh = (c, v) => { for (const x of c) SH[x] = v; };
  sh('pbm', [0, 0, .05, 1, 0, 3.4]); sh('fv', [.10, .05, 0, .45, .8, 2.6]); sh('θð', [.22, .12, 0, 0, .7, 1.2]); sh('tdnlɾʔ', [.22, .16, 0, 0, .45, .8]); sh('sz', [.12, .32, 0, 0, .9, 1.1]); sh('ɹɜɚ', [.26, 0, .42, 0, .2, 1.2]); sh('ʃʒʧʤ', [.18, 0, .62, 0, .7, 1.6]); sh('kɡŋh', [.32, .08, 0, 0, .15, .5]); sh('w', [.10, 0, .95, 0, 0, 1.8]); sh('j', [.18, .42, 0, 0, .3, .8]);
  sh('i', [.20, .75, 0, 0, .35, 1.1]); sh('ɪ', [.32, .42, 0, 0, .3, 1]); sh('ɛ', [.60, .34, 0, 0, .3, 1.1]); sh('æa', [.88, .36, 0, 0, .25, 1.2]); sh('ɑ', [1, .05, 0, 0, .1, 1.2]); sh('ɔɒ', [.82, 0, .45, 0, 0, 1.2]); sh('ʌ', [.64, .08, 0, 0, .15, 1]); sh('əɐᵊᵻ', [.38, .06, .03, 0, .15, .6]); sh('u', [.18, 0, .9, 0, 0, 1.4]); sh('ʊ', [.30, 0, .6, 0, 0, 1.1]);
  const TWO = { A: 'ɛɪ', I: 'aɪ', O: 'ɔʊ', Q: 'əʊ', W: 'aʊ', Y: 'ɔɪ' }, MOUTH = ['open', 'wide', 'round', 'press', 'teeth'];

  const PARTS = ['mind', 'eyes', 'voice', 'tone', 'hear', 'draw'], STEPS = 64, STEP = 1 / 40, WAVE = 128, LEAD = 30;

  window.makeSignal = function (seed = 7) {
    let R, track, last, blink, look, nod, head, m, acc, ring, ringT, near, asked, level, hearRing, hearT, hearLevel, goal, sleepy;
    const s = {
      v: 1, t: 0, dt: 0, seed, wake: 0, head: { yaw: 0, pitch: 0, roll: 0 }, eyes: { left: 1, right: 1, x: 0, y: 0 }, brow: 0, mouth: { open: 0, wide: 0, round: 0, press: 0, teeth: 0 },
      voice: { on: 0, loud: 0, beat: 0, hist: new Float32Array(STEPS), wave: new Float32Array(WAVE) }, hear: { on: 0, loud: 0, hist: new Float32Array(STEPS) }, think: 0, parts: { mind: 1, eyes: 1, voice: 1, tone: 1, hear: 1, draw: 1 },
      touch: { x: 0, y: 0, on: 0 }, light: { night: 1, dusk: 0, day: 0 }, col: { bg: [4 / 255, 6 / 255, 12 / 255], ink: [239 / 255, 244 / 255, 1], cool: [170 / 255, 196 / 255, 1], hot: [243 / 255, 247 / 255, 1], you: [1, 190 / 255, 122 / 255] }, calm: false, detail: 0, phase: 'asleep'
    };
    function reset(awake = 0, sd = seed) {
      R = random(s.seed = seed = sd); track = null; last = -1; blink = { t: -1, next: 1.6, twice: false, since: 9 }; look = { x: 0, y: 0, tx: 0, ty: 0, next: .8, away: false }; nod = { p: 0, v: 0 }; head = { yaw: 0, pitch: 0, roll: 0, vy: 0, vp: 0, vr: 0 }; m = new Float32Array(5); acc = new Float32Array(5); ring = new Float32Array(STEPS + 1); hearRing = new Float32Array(STEPS + 1); ringT = hearT = level = hearLevel = asked = 0; near = 0; sleepy = awake;
      goal = { wake: awake, think: 0, hear: 0, turn: 0, tilt: 0, brow: 0, parts: null, force: null }; s.t = 0; s.wake = awake; s.think = 0; s.voice.on = s.voice.loud = s.voice.beat = s.hear.on = s.hear.loud = s.brow = 0; s.voice.hist.fill(0); s.voice.wave.fill(0); s.hear.hist.fill(0); for (const k of PARTS) s.parts[k] = 1; tick(1e-4, null, 0);
    }
    // each sound pulls the mouth with its own weight, a little before and after its own time
    function shape(t) {
      acc.fill(0); if (!track) return acc; const { ph, at } = track, n = ph.length; let sum = 0, i = 0; while (i < n && at[i + 1] < t - 150) i++;
      const pull = (v, a, b) => { if (!v) return; const c = (a + b) / 2, w = (b - a) / 2 + 58, d = Math.abs(t - c) / w; if (d >= 1) return; const g = (.5 + .5 * Math.cos(d * Math.PI)) * v[5]; for (let q = 0; q < 5; q++) acc[q] += v[q] * g; sum += g; };
      for (let j = Math.max(0, i - 1); j < n && at[j] < t + 170; j++) { const c = ph[j], a = at[j], b = at[j + 1]; if ('ˈˌː'.includes(c)) continue; if (TWO[c]) { const h = a + (b - a) * .6; pull(SH[TWO[c][0]], a, h); pull(SH[TWO[c][1]], h, b); } else if (SH[c]) pull(SH[c], a, b); else if (' .,?!;:—-'.includes(c)) { const w = (b - a) / 2 + 46, d = Math.abs(t - (a + b) / 2) / w; if (d < 1) sum += (.5 + .5 * Math.cos(d * Math.PI)) * (b - a > 90 ? 1 : .25); } }
      const k = sum > 0 ? 1 / Math.max(sum, .5) : 0; for (let q = 0; q < 5; q++) acc[q] *= k; return acc;
    }
    const stress = (a, b) => { let x = 0; if (track) for (let j = 0; j < track.ph.length; j++) if (track.at[j] >= a && track.at[j] < b) x = Math.max(x, track.ph[j] === 'ˈ' ? 1 : track.ph[j] === 'ˌ' ? .4 : 0); return x; };
    const push = (r, v) => { r.copyWithin(1, 0, STEPS); r[0] = v; }, read = (r, f, now, out) => { for (let i = 0; i < STEPS; i++) out[i] = mix(i ? r[i - 1] : now, r[i], f); };
    function doBlink(p) { if (blink.t < 0 && blink.since > 1.1 && R() < p) { blink.t = 0; blink.twice = R() < .1; } }

    /** One picture further. audio: milliseconds into the line she is speaking, or null; heard: how loud the person is, 0..1 */
    function tick(dt, audio = null, heard = 0) {
      s.dt = dt; s.t += dt; const t = s.t, sd = seed * 13, up = r => 1 - Math.exp(-dt * r), talk = !!track && audio !== null && audio > -200 && audio < track.ms + 120;
      // awake: even progress in both directions, the being gives it its shape
      if (s.wake < goal.wake) s.wake = Math.min(goal.wake, s.wake + dt / 3.2); else if (s.wake > goal.wake) s.wake = Math.max(goal.wake, s.wake - dt / 2.4); const awake = ss(.45, .9, s.wake);
      s.think += (goal.think - s.think) * up(goal.think > s.think ? 3 : 5); s.hear.on += (goal.hear - s.hear.on) * up(goal.hear > s.hear.on ? 7 : 4); s.voice.on += ((talk ? 1 : 0) - s.voice.on) * up(talk ? 14 : 4.5);
      // loudness, now and the last 1.6 s of it
      let loud = 0; if (talk) { const i = audio / 10, a = Math.floor(i); loud = a >= 0 && a < track.env.length - 1 ? mix(track.env[a], track.env[a + 1], i - a) : 0; } level += (loud - level) * up(loud > level ? 40 : 22); hearLevel += (heard * goal.hear - hearLevel) * up(heard > hearLevel ? 30 : 14); s.voice.loud = level; s.hear.loud = hearLevel;
      ringT += dt / STEP; while (ringT >= 1) { ringT--; push(ring, level); push(hearRing, hearLevel); } read(ring, ringT, level, s.voice.hist); read(hearRing, ringT, hearLevel, s.hear.hist);
      if (talk && track.pcm) { let p = Math.round(audio / 1000 * track.rate), e = Math.min(track.pcm.length - 2, p + track.rate / 90 | 0); while (p > 0 && p < e && !(track.pcm[p] <= 0 && track.pcm[p + 1] > 0)) p++; let lp = 0; for (let i = 0; i < WAVE; i++) { const v = track.pcm[p + i - (WAVE >> 1)] || 0; lp += (v - lp) * .55; s.voice.wave[i] += (lp * 2.4 - s.voice.wave[i]) * .6; } } else for (let i = 0; i < WAVE; i++) s.voice.wave[i] *= Math.exp(-dt * 14);
      // the mouth: the sound decides when and which shape, loudness only how far
      const v = shape(talk ? audio + LEAD : -1e6), lv = Math.min(1.15, .62 + level * .72); for (let i = 0; i < 5; i++) m[i] += ((talk ? v[i] * (i === 0 ? lv : 1) : 0) - m[i]) * up(34); MOUTH.forEach((k, i) => s.mouth[k] = lim(m[i])); s.mouth.open *= 1 - .92 * ss(.35, .85, s.mouth.press);
      // stressed syllables: a beat, and a small nod
      if (talk) { const x = last < audio ? stress(last, audio) : 0; if (x) { s.voice.beat = Math.max(s.voice.beat, x * (.55 + .45 * level)); if (!asked) nod.v += x * 13; } last = audio; } else last = -1; s.voice.beat *= Math.exp(-dt * 5.5); nod.v += (-nod.p * 150 - nod.v * 17) * dt; nod.p += nod.v * dt;
      // a question ends with a tilt and lifted brows. That comes from the text, no loudness tells it.
      const q = talk && track.asks ? track.asks.some(([a, b]) => audio > a && audio < b) : false; asked += ((q ? 1 : 0) - asked) * up(q ? 6 : 2.2); if (asked < .01) asked = 0;
      // where she looks: the eyes jump and hold, and mostly they are on you
      look.next -= dt; if (look.next < 0) { const far = !talk && !goal.hear && !look.away && R() < (goal.think ? .7 : .26); look.away = far; if (goal.think > .5) { look.tx = mix(-.62, .1, R()); look.ty = mix(.28, .72, R()); look.next = .7 + R() * 1.5; } else if (far) { look.tx = (R() < .5 ? -1 : 1) * mix(.32, .72, R()); look.ty = mix(-.32, .34, R()); look.next = .6 + R() * .9; doBlink(.45); } else { const a = R() * 6.283, r = R() * (talk ? .13 : .09); look.tx = Math.cos(a) * r; look.ty = Math.sin(a) * r * .6; look.next = (goal.hear ? .9 : .5) + R() * 2; } }
      const jump = up(38); look.x += (look.tx - look.x) * jump; look.y += (look.ty - look.y) * jump; s.eyes.x = look.x * awake; s.eyes.y = look.y * awake;
      // blinking: about 17 a minute at rest, more while talking, often where a phrase ends; closing is fast, opening is slower
      blink.next -= dt; blink.since += dt; if (talk && track.stops) for (const x of track.stops) if (audio >= x && audio - dt * 1000 < x) doBlink(.5); if (blink.next < 0 && blink.t < 0) { blink.t = 0; blink.twice = R() < .1; } let b = 0; if (blink.t >= 0) { blink.t += dt; const x = blink.t; b = x < .085 ? x / .085 : x < .12 ? 1 : 1 - (x - .12) / .2; b = lim(b); b = b * b * (3 - 2 * b); if (x > .32) { blink.t = -1; blink.since = 0; blink.next = blink.twice ? .12 : talk ? 1.5 + R() * 2.4 : 2.2 + R() * 3.6; blink.twice = false; } }
      const lid = Math.max(1 - ss(.55, .95, s.wake), b, goal.think * s.think * .22, Math.max(0, -look.y) * .25); s.eyes.left = s.eyes.right = lid;
      // the head follows the eyes, late and only partly, and it is never quite still
      const yaw = goal.turn + look.x * 7 + noise(t * .21, sd + 1) * 2.6 + (talk ? noise(t * .55, sd + 4) * 2 : 0) - s.think * 4, pitch = goal.tilt + look.y * 4 + noise(t * .19, sd + 2) * 1.5 + s.think * 2.5 + (talk ? noise(t * .6, sd + 5) * 1.1 : 0), roll = noise(t * .16, sd + 3) * 1.5 + s.hear.on * 2.6 + asked * 3 - s.think * 1.4;
      for (const [k, w, g, f] of [['yaw', 'vy', yaw, 3.6], ['pitch', 'vp', pitch, 3.8], ['roll', 'vr', roll, 2.6]]) { head[w] += ((g * awake - head[k]) * f * f - 2 * f * head[w]) * dt; head[k] += head[w] * dt; } s.head.yaw = head.yaw; s.head.pitch = head.pitch - nod.p * 2.2; s.head.roll = head.roll;
      s.brow += (lim(goal.brow + asked * .55 + s.hear.on * .12 - s.think * .18 + s.voice.beat * .16, -1, 1) - s.brow) * up(9);
      if (goal.parts) for (const k of PARTS) { const g = goal.parts[k] ?? 1, d = g - s.parts[k]; s.parts[k] = Math.abs(d) < dt / 1.6 ? g : s.parts[k] + Math.sign(d) * dt / 1.6; }
      s.phase = s.wake <= 0 ? 'asleep' : s.wake < 1 && goal.wake ? 'waking' : !goal.wake ? 'falling asleep' : talk ? 'speaking' : goal.think ? 'thinking' : goal.hear ? 'listening' : 'idle';
      if (goal.force) { const f = goal.force; for (const k in f) if (f[k] && typeof f[k] === 'object') Object.assign(s[k], f[k]); else s[k] = f[k]; for (const k of ['voice', 'hear']) if (f[k] && 'loud' in f[k]) s[k].hist.fill(f[k].loud); } return s;
    }
    /** What should be: { wake, think, hear, turn, tilt, brow, parts: {mind: 0, …} , force: {head: {yaw: 12}} } ; force overrides everything, for looking at one pose */
    function set(o) { if ('think' in o && o.think !== goal.think) look.next = 0; Object.assign(goal, o); if ('parts' in o && o.parts && o.now) for (const k of PARTS) s.parts[k] = o.parts[k] ?? 1; }
    function say(tr) { track = tr; last = -1; near = 0; }
    reset(0); return { s, set, say, tick, reset, get track() { return track; }, get goal() { return goal; } };
  };
  window.makeSignal.noise = noise; window.makeSignal.random = random; window.makeSignal.PARTS = PARTS;
})();
