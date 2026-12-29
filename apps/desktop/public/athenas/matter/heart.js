// The one warm light in her: a few coals, and the glow around them. While she sleeps it is all that is awake of her, and
// it lies where she sleeps. Somebody who was made without a heart has none of this.
(function () {
  'use strict';
  const { max, exp } = Math;
  const { mix, smooth } = window.Matter.own;

  const GLOW_PLACE = `
uniform vec3 uAt; // where it is, and how far it reaches
out vec2 d;
void main() { d = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; gl_Position = place(uAt.xy + d * uAt.z); }`;
  const GLOW = `
uniform vec4 uGlow; // its colour, and how strong it is
in vec2 d;
out vec4 o;
void main() {
  float r = length(d);
  if (r > 1.) discard;
  float around = exp(-r * r * 7.) - .0009, core = exp(-r * r * 90.);
  if (uDay > .5) {
    float a = clamp(around * uGlow.a * .55 + core * uGlow.a, 0., 1.);
    o = vec4(mix(uGlow.rgb, uGlow.rgb * .55, core) * a * .8, a);
  } else o = vec4((uGlow.rgb * around * .55 + mix(uGlow.rgb, vec3(1.), .6) * core) * uGlow.a, 0.);
}`;

  const COALS_PLACE = `
out vec2 q;
void main() {
  float near;
  q = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * .11;
  gl_Position = place(pose(uHeart + q * uHer, relief(uHeart), .02 * uHer, near));
}`;
  const COALS = `
uniform float uPulse;
in vec2 q;
out vec4 o;
void main() {
  float px = 1. / (uScale * uHer), v = 0.;
  for (int i = 0; i < 24; i++) {
    float f = float(i), turns = f * 2.39996, far = .0125 * sqrt(f) * (1. + .5 * (chance(vec2(f, 1.)) - .5));
    vec2 d = q - vec2(cos(turns), sin(turns) * .8) * far;
    float wide = max(mix(.0062, .0020, chance(vec2(f, 2.))), .7 * px);
    float glows = .75 + .25 * sin(uTime * (.6 + chance(vec2(f, 3.))) + f) * uFree;
    v += exp(-dot(d, d) / (wide * wide)) * mix(1., .35, far / .06) * glows;
  }
  v *= uPulse * partAt(uHeart);
  if (uDay > .5) { o = ink(mix(vec3(1.), vec3(.80, .36, .03), clamp(v, 0., .95)), uPaper); return; }
  o = vec4(mix(vec3(1., .62, .26), vec3(1., .93, .80), clamp(v * .8, 0., 1.)) * min(v, 1.1), 0.);
}`;

  const TONE = 3; // of `parts` in moves.js: her voice is chosen

  /** How bright her heart is: it comes up with her and goes with her breath. */
  const beatOf = ({ wake, breath }) => smooth(0.45, 0.85, wake) * (0.72 + 0.28 * breath);

  function heartOf(desk, { her, hue }, { day }) {
    const { gl } = desk;
    const { size, heart } = her;
    const glow = desk.program(GLOW_PLACE, GLOW, 'the glow of her heart');
    const coals = desk.program(COALS_PLACE, COALS, 'her heart');
    const warm = day ? [0.93, 0.55, 0.1] : [1, 0.66, 0.3].map((v, i) => mix(hue[i], v, 0.6));

    function drawGlow(view, now) {
      const { wake, breath, parts } = now;
      const asleep = 1 - smooth(0.02, 0.3, wake);
      const waking = exp(-(((wake - 0.12) / 0.09) ** 2)); // it flares up when she wakes
      const chosen = mix(0.25, 1, parts[TONE]) * (day ? 1 : mix(0.8, 1.7, smooth(0.5, 0.9, wake)));
      const strong = mix(0.28, 0.62 + 0.3 * breath, asleep) + waking * 0.9 + now.glow * 0.448;
      const wide = size * (mix(0.27, 0.3 + 0.05 * breath, asleep) + 0.35 * waking + 0.16 * now.glow);
      const u = desk.wear(glow, view);
      gl.uniform3f(u.uAt, heart[0], mix(heart[1], desk.bedOf(view), asleep), wide * max(1, 0.05 / view.to[2]));
      gl.uniform4f(u.uGlow, ...warm, max(0, strong * chosen));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    return (view, now) => {
      drawGlow(view, now);
      if (beatOf(now) <= 0.01) return;
      gl.uniform1f(desk.wear(coals, view).uPulse, beatOf(now));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
  }

  /** What her heart gives to the embers around it. */
  const shineOf = ({ heartless }, now) => (heartless ? 0 : beatOf(now) * mix(0.24, 1, now.parts[TONE]));

  Object.assign(window.Matter.own, { heartOf, shineOf });
})();
