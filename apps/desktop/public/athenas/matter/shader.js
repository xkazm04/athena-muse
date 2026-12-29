// The part of the shaders that all her programs share: where a place of her picture is now, and what the light does
// there. The text is always the same. What depends on her comes in as a number or a texture, never as a word.
(function () {
  'use strict';

  const GIVEN = `
uniform sampler2D uRelief;       // depth, how much it belongs to the head, how loose it hangs, how far from her heart
uniform sampler2D uFolds;        // the lines of her face, see foldsOf in measures.js
uniform sampler2D uLean;         // which way she leans to the light at a place
uniform vec2 uSize;              // of her picture
uniform vec2 uFace, uNeck, uHeart, uBed; // middle of her face, where her head turns, her heart, where she sleeps
uniform vec4 uMouth;             // its left and right end, the height of its line, where the chin stops to sink
uniform vec4 uEye[2], uIris[2];  // left and right end and the height its lids are told from; middle and radius
uniform vec2 uLooks;             // which way her pose takes her face
uniform float uHer;              // her measure: from her eyes to her chin
uniform int uEyes;               // what her eyes are, see EYES in measures.js
uniform vec3 uHue, uIrisHue;     // her own colour, and the one of her eyes
uniform vec4 uSun;               // where the light comes from, and what keeps her as bright as her picture
uniform float uDay, uScale;      // she is dark on light; pixels to one point of her picture
// what goes on in her, see moves.js
uniform mat3 uHead, uLate;
uniform vec4 uBody, uSway, uJaw, uTouch, uDoes, uGaze;
uniform vec3 uYou, uPaper, uLight;
uniform vec2 uLid;
uniform float uTime, uWake, uFree, uVoice[33], uHeard[33], uParts[6], uBeat; // uBeat: how bright her heart is
uniform bool uWhole;             // everything of her is decided
`;

  const NUMBERS = `
float sq(float x) { return x * x; }
float lum(vec3 c) { return dot(c, vec3(.3, .59, .11)); }
float chance(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// from 0 at a to 1 at b, softly. Unlike smoothstep it may also run downwards
float ease(float a, float b, float x) { x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); }
vec4 relief(vec2 p) { return textureLod(uRelief, p / uSize, 0.); }
vec4 fold(float u, int row) { return textureLod(uFolds, vec2((clamp(u, 0., 1.) * 63. + .5) / 64., (float(row) + .5) / 4.), 0.); }
`;

  const FACE = `
// Her lips at x: their closed line, how far the lower one goes when she opens her mouth, and how far the upper
vec3 lips(float x) {
  vec4 l = fold((x - uMouth.x) / (uMouth.y - uMouth.x), 2);
  float inside = step(uMouth.x, x) * step(x, uMouth.y);
  return vec3(uMouth.z + l.x, l.y * inside, l.z * inside);
}
// Everything below her lips sinks: the lip by the shape of the opening, the chin as far as it sinks
float lower(vec2 p, vec3 l) {
  float wide = uMouth.y - uMouth.x, aside = abs(p.x * 2. - uMouth.x - uMouth.y) / wide, deep = max(p.y - l.x, 0.);
  float chin = fold(deep / (uMouth.w - l.x), 3).x * (1. - ease(.6, 2.1, aside));
  return uJaw.x * mix(chin, l.y, exp(-deep / (wide * .2)));
}
float upper(vec2 p, vec3 l) { return -uJaw.x * l.z * exp((p.y - l.x) / ((uMouth.y - uMouth.x) * .2)); }
// wide, round and pressed lips
vec2 shape(vec2 p, float line) {
  float wide = uMouth.y - uMouth.x, middle = (uMouth.x + uMouth.y) * .5, v = (p.y - line) / wide;
  float aside = abs(p.x - middle) * 2. / wide, near = exp(-9. * v * v) * (1. - ease(.85, 1.7, aside));
  float pressed = .24 * uJaw.w * exp(-30. * v * v) * (1. - ease(.85, 1.3, aside));
  return vec2((p.x - middle) * (.09 * uJaw.y - .2 * uJaw.z) * near, -(p.y - line) * pressed);
}
// Lids, brows and jaw carry what lies on them. side: does it hang on the upper lip (-1) or on the lower (1)?
vec2 mimic(vec2 p, float side) {
  vec2 d = vec2(0.);
  for (int k = 0; k < 2; k++) {
    vec4 eye = uEye[k];
    float wide = eye.y - eye.x, u = (p.x - eye.x) / wide;
    if (u <= -.15 || u >= 1.15) continue;
    vec3 t = fold(u, k).xyz + eye.z; // crease, upper lid, lower lid
    float high = t.z - t.x;
    if (uEyes != LIDS && p.y > t.x - high && p.y < mix(t.y, t.z, .42))
      d.y += uLid[k] * (t.z - t.y) * ease(t.x - .4 * high, t.y - .5, p.y);
    float brow = ease(t.x + .02 * wide, t.x - .10 * wide, p.y) * ease(t.x - .60 * wide, t.x - .38 * wide, p.y);
    d.y -= uGaze.w * .075 * wide * brow * ease(-.15, .1, u) * ease(1.15, .9, u);
  }
  vec3 l = lips(p.x);
  if (abs(p.x - uFace.x) < uHer && p.y > uFace.y && p.y < uMouth.w + uHer) {
    d += shape(p, l.x);
    d.y += side > 0. ? lower(vec2(p.x, max(p.y, l.x)), l) : upper(vec2(p.x, min(p.y, l.x)), l);
  }
  return d;
}
`;

  const POSE = `
// From her resting place to where it is now: hair in the air, a hand that comes near, the head in space and what hangs
// from it a little late, breath, and leaning in to listen. R: her relief there. before: how far in front of its place.
// near: how much larger it looks for being nearer
vec2 pose(vec2 p, vec4 R, float before, out float near) {
  float far = length(p - uFace) / uHer, z = R.x * uHer, eye = 7. * uHer;
  float side = sign(p.x - uFace.x) * min(1., abs(p.x - uFace.x) / (.4 * uHer));
  vec2 h = p / uHer;
  vec2 wind = vec2(
    sin(far * 4.6 - uSway.x * 1.7 + side + 1.2 * sin(h.y * 2. + uSway.y)),
    .75 * sin(far * 4. - uSway.z * 1.5 + 2. - side * 1.6 + 1.2 * sin(h.x * 1.9 + uSway.w)));
  p += uBody.w * R.z * uHer * .017 * wind;
  p += uBody.w * (1. - R.y) * uHer * .004 * vec2(sin(h.y * 3.2 + uSway.x), .7 * sin(h.x * 2.8 + uSway.z));
  if (uTouch.z > 0.) {
    vec2 t = uTouch.xy - p;
    p += t * .12 * R.z * uTouch.z * exp(-dot(t, t) / sq(.3 * uHer));
  }
  vec3 a = vec3(p - uNeck, z + before), b = mix(uHead * a, uLate * a, R.z);
  near = mix(1., (eye - z) / (eye - b.z), R.y) * (1. + (1. - R.y) * before / eye);
  vec2 o = mix(p + (p - uNeck) * before / eye, uNeck + b.xy * near, R.y);
  float chest = (p.y - uHeart.y) / (.6 * uHer);
  o.y -= uHer * (uBody.x * .0085 * exp(-chest * chest) * (1. - R.y) + uBody.y * .004 * R.y);
  o.x += (p.x - uNeck.x) * .0028 * uBody.x * (1. - R.y);
  float leans = 1. + uBody.z * (.018 + .03 * max(R.x, 0.) * R.y);
  near *= leans;
  return uHeart + (o - uHeart) * leans;
}
`;

  const LIGHT = `
// How loud her voice is, and the person's, so far from where it begins (0 to 1)
float voiceAt(float d) { float f = clamp(d, 0., 1.) * 31.99; int i = int(f); return mix(uVoice[i], uVoice[i + 1], fract(f)); }
float heardAt(float d) { float f = clamp(d, 0., 1.) * 31.99; int i = int(f); return mix(uHeard[i], uHeard[i + 1], fract(f)); }
// How far a place is from where her voice comes from: 0 between heart and mouth, 1 at her outermost
float way(vec2 p) {
  vec2 up = vec2((uMouth.x + uMouth.y) * .5, uMouth.z) - uHeart;
  float t = clamp(dot(p - uHeart, up) / dot(up, up), 0., 1.);
  return length(p - uHeart - up * t) / (1.7 * uHer);
}
// While she is being met, the parts of her that nobody has decided yet are dim
float partAt(vec2 p) {
  if (uWhole) return 1.;
  vec2 h = (p - uFace) / uHer, top = h - vec2(0., -1.1), eyes = h * vec2(.6, 1.) - vec2(0., -.42), lips_ = h - vec2(0., .35);
  float mind = exp(-dot(top, top) / .35), sight = exp(-dot(eyes, eyes) / .05), voice = exp(-dot(lips_, lips_) / .09);
  float tone = exp(-dot(p - uHeart, p - uHeart) / sq(.45 * uHer));
  float ears = ease(.55, 1., abs(h.x)) * ease(1., .3, h.y), body = ease(.9, 1.5, h.y);
  float on = mind * uParts[0] + sight * uParts[1] + voice * uParts[2] + tone * uParts[3] + ears * uParts[4] + body * uParts[5];
  return mix(.24, 1., (on + 1e-3) / (mind + sight + voice + tone + ears + body + 1e-3));
}
// What her voice, the person's voice and her thoughts do to a light. voice: hers, as it arrives here. It may lift no
// place by more than .07 of full light: a flash begins at .1, and words come four or five times a second
vec3 glow(vec3 c, vec2 p, vec4 R, float voice) {
  float heard = heardAt(length(p - uHeart) / (1.9 * uHer)), l = lum(c);
  vec3 more = c * 1.1 * voice;
  c += more * min(1., .07 / (2.2 * pow(max(l, .04), 1.2) * max(lum(more), 1e-4)));
  c = mix(c, c * .6 + uYou * .75 * l, clamp(heard * .95, 0., .8));
  c *= 1. - uDoes.y * .30 * (1. - R.y) + uDoes.y * .10 * R.y;
  c *= partAt(p);
  return c * mix(vec3(1.), vec3(1.05, .97, .87), uLight.y);
}
// One light falls on all of her. She has a near side and a far one, and they change places a little when she turns. By
// day the near side has less ink
float sun(vec2 p, vec4 R) {
  vec3 n = textureLod(uLean, p / uSize, 0.).xyz * 2. - 1.;
  n = normalize(mix(n, uHead * n, R.y));
  float w = ease(0., 1., dot(n, uSun.xyz) * .74 + .26);
  return uDay > .5 ? mix(1.34, .76, w) : uSun.w * mix(.24, 1.55, w);
}
// And her eyes and her heart light what is around them. Behind closed lids the light is as wide as the lid
vec3 shine(vec2 p) {
  vec3 o = vec3(0.);
  if (uDay > .5) return o;
  for (int k = 0; k < 2; k++) {
    vec2 d = (p - uIris[k].xy) / uHer;
    float wide = (uEye[k].y - uEye[k].x) / uHer;
    float lids = 1.5 * exp(-sq(d.x / (.52 * wide)) - sq(d.y / (.20 * wide))) * (1. - .6 * uLid[k]);
    float open = (.75 * exp(-dot(d, d) / .022) + .30 * exp(-dot(d, d) / .13)) * (1. - .8 * uLid[k]);
    o += uIrisHue * ease(.80, 1., uWake) * (uEyes == LIDS ? lids : open);
  }
  vec2 h = (p - uHeart) / uHer;
  return o + vec3(1., .64, .30) * uBeat * (.9 * exp(-dot(h, h) / .030) + .35 * exp(-dot(h, h) / .20));
}
`;

  /** What stands before every shader of hers. `Kit`: public/athenas/kit.js. */
  const headOf = (Kit) =>
    [
      '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;',
      `const int LIDS = ${window.Matter.own.EYES.lids}, OF_LIGHT = ${window.Matter.own.EYES.glow};`,
      ...[Kit.GLSL.place, Kit.GLSL.ink, GIVEN, NUMBERS, FACE, POSE, LIGHT],
    ].join('\n');

  Object.assign(window.Matter.own, { headOf });
})();
