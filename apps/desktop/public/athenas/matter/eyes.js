// Her eyes, in the way that was chosen for them. An open eye is the one that was drawn: what the picture has inside the
// ring, moved a little to where she looks, with a lid that comes down over it. The other three are lights behind her
// embers without an edge of their own: a slit that glows, closed lids that glow, and an eye that is only light.
(function () {
  'use strict';
  const { EYES } = window.Matter.own;

  const PLACE = `
out vec2 p;
flat out int n;
void main() {
  n = gl_InstanceID;
  vec4 eye = uEye[n];
  float wide = eye.y - eye.x, near;
  p = vec2(mix(eye.x - .40 * wide, eye.y + .40 * wide, float(gl_VertexID & 1)), eye.z + (float(gl_VertexID >> 1) * 2. - 1.) * .72 * wide);
  gl_Position = place(pose(p, relief(p), .02 * uHer, near));
}`;

  /** What every kind of eye begins with, and how a light ends up on the ground of night or day. */
  const COMMON = `
in vec2 p;
flat in int n;
out vec4 o;
// embers in the air, none in line with another; the higher many, the more of them there are
float sparks(vec2 p, float many) {
  float o = 0.;
  for (int i = 0; i < 4; i++) {
    vec2 id = floor(p - .5) + vec2(i & 1, i >> 1), d = p - id - vec2(chance(id), chance(id + 7.));
    float h = chance(id + 3.), b = chance(id + 5.);
    o += exp(-dot(d, d) / mix(.010, .045, b * b)) * ease(h - .1, h + .1, many * 1.2) * (.35 + 1.1 * b * b);
  }
  return o;
}
// v: how bright it is here, cover: how much of what lies behind it hides
void shown(float v, float cover, float on) {
  v *= (1. + uGaze.z) * on;
  if (uDay > .5) {
    vec3 dark = mix(uIrisHue * uIrisHue * .18, uHue * uHue * .45, .6);
    o = ink(mix(vec3(1.), dark, clamp(cover * on * 1.1, 0., .9)), uPaper);
  } else o = vec4(mix(uIrisHue * uHue, vec3(1.), .45 * min(v * v, 1.)) * v, min(cover, 1.) * .4 * on);
}
void main() {
  vec4 eye = uEye[n];
  float wide = eye.y - eye.x, u = (p.x - eye.x) / wide, shut = uLid[n], px = 1. / (uScale * wide);
  float inside = max(1. - sq(u * 2. - 1.), 0.), on = ease(.80, 1., uWake) * partAt(vec2(uFace.x, eye.z));
  vec3 here = fold(u, n).xyz + eye.z, middle = fold(.5, n).xyz + eye.z; // crease, upper lid, lower lid
  vec2 d = (p - vec2((eye.x + eye.y) * .5, mix(middle.y, middle.z, .5))) / wide;
`;

  /** One glowing wire, bent as her lid is, that swells where she looks. */
  const SLIT = `
  float halo = exp(-sq(d.x / .40) - sq(d.y / .21)) * ease(.62, .36, abs(d.y)) * ease(.90, .62, abs(d.x));
  float looks = exp(-sq((u - .5 - .42 * uGaze.x) / .24));
  float ends = mix(eye.z + fold(0., n).y, eye.z + fold(1., n).y, u), bend = (here.y - ends) * .35;
  float y = (p.y - mix(middle.y, middle.z, .55) - bend - uGaze.y * .02 * wide) / wide;
  float thick = (.009 + .020 * looks * looks) * (1. - .8 * shut) + .35 * px;
  float v = exp(-sq(y / thick)) * (.42 + .85 * looks) * ease(0., .5, inside);
  v += .30 * exp(-abs(y) / .05) * looks * inside * (1. - shut) + .16 * halo * (1. - .8 * shut);
  shown(v, uDay > .5 ? v - .13 * halo : v, on);
}`;

  /** The lid itself glows; a blink is a short dimming. */
  const LIDS = `
  float looks = exp(-sq((u - .5 - .42 * uGaze.x) / .24));
  float y = (p.y - here.z) / wide, line = .35 * exp(-sq(y / (.016 + .35 * px)));
  line *= mix(.6, 2.2 * sparks((p - eye.xy) / wide * vec2(22.), .8), ease(.02, .008, px));
  float v = (.40 * exp(-sq(y / (y < 0. ? .13 : .05))) * (.55 + .75 * looks) + line) * ease(0., .7, inside) * (1. - .75 * shut);
  shown(v, v * .8, on);
}`;

  /** Her embers part around a light and come closer together towards its middle, which is where she looks. */
  const GLOW = `
  float halo = exp(-sq(d.x / .40) - sq(d.y / .21)) * ease(.62, .36, abs(d.y)) * ease(.90, .62, abs(d.x));
  float open = 1. - .94 * shut, high = max((middle.z - middle.y) * .5 / wide, .05) * 1.2 * open;
  float arch = pow(max(1. - sq(d.x / .55), 0.), .8), y = abs(d.y + .10 * (1. - arch) * high) / (high * arch + .006);
  float fills = exp(-1.1 * y * y) * ease(0., .55, arch);
  vec2 g = (d - vec2(.20 * uGaze.x, .05 * uGaze.y)) * vec2(1., 1.5), h = d * vec2(1., 1.9), at = (p - eye.xy) / wide;
  float looks = exp(-dot(g, g) / .016) * open;
  float around = .42 * exp(-dot(h, h) / .16) * open * ease(.72, .45, abs(d.y)) * ease(.90, .65, abs(d.x));
  float m = clamp(fills * .55 + .95 * looks + around, 0., 1.);
  float many = 1.9 * sparks(at * 7., m) + 1.5 * sparks(at * 11. + 3.7, m) + 1.2 * sparks(at * 9. + 8.1, m * m);
  float v = mix(m * .9, m * m * .30 + many * ease(.10, .55, m), ease(.060, .025, px)) + 1.1 * looks * looks * fills;
  v += .08 * halo * open;
  shown(v, v, on);
}`;

  /** By day the same eye in ink: its light is paper, its dark is ink. */
  const DRAWN = `
  vec3 iris = uIris[n].xyz;
  vec2 at = (p - iris.xy) / iris.z;
  float soft = .10 + .8 / (uScale * iris.z);
  float lid = ease(-soft, soft, at.y + 1.35 - 2.9 * shut) * (1. - ease(.85, 1., shut));
  vec3 k = texture(uDrawn, (p - uGaze.xy * iris.z * .6 - uCut.xy) / uCut.zw).rgb;
  float bright = max(k.r, max(k.g, k.b));
  if (uDay > .5) {
    float disc = ease(1.20, .98, length(at)) * ease(-.09, .09, at.y + .62 - .30 * at.x * at.x) * lid * on;
    vec3 tone = mix(uIrisHue * uIrisHue * .10, mix(uHue, vec3(1.), .30), ease(.12, .80, bright));
    o = ink(mix(vec3(1.), tone, disc), uPaper);
    return;
  }
  float disc = ease(1.42, 1.18, length(at)) * lid * on;
  o = vec4(k * (1.05 + uGaze.z) * disc, bright * disc);
}`;

  const DRAWN_FROM = 'uniform sampler2D uDrawn;\nuniform vec4 uCut;'; // the eyes of her picture, and where that cut lies
  const BY_KIND = { [EYES.slit]: SLIT, [EYES.lids]: LIDS, [EYES.glow]: GLOW };

  function eyesOf(desk, { her, eyes }) {
    const { gl } = desk;
    const kind = eyes ? DRAWN : BY_KIND[her.eyesAre];
    const program = desk.program(PLACE, (eyes ? DRAWN_FROM : '') + COMMON + kind, 'her eyes');
    const drawn = eyes && desk.texture({ w: eyes.w, h: eyes.h, data: eyes.data, mips: true });
    return (view, { wake }) => {
      if (wake <= 0.8) return;
      const u = desk.wear(program, view);
      if (eyes) {
        desk.bind(u, 'uDrawn', drawn);
        gl.uniform4f(u.uCut, eyes.x, eyes.y, eyes.w, eyes.h);
      }
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 2);
    };
  }

  Object.assign(window.Matter.own, { eyesOf });
})();
