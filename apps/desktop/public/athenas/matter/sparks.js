// Embers. Each is a thing of its own: it hangs in warm air, the loose ones rise with it, burn out and are followed by
// another. Asleep they are a bed of coals; she wakes out of the heat above it. By day they are flecks of ink, and asleep
// a little heap of ash.
(function () {
  'use strict';
  const { min, round } = Math;

  const PLACE = `
uniform highp sampler2D uEmbers; // three texels for each, see tableOf in taken.js
uniform vec2 uWind;
uniform float uGathers;
flat out vec4 c;                 // its light, and how much of it is there
flat out float hot, reach;       // how hot it is, and how far its picture reaches, in its own widths
vec4 texel(int k) { return texelFetch(uEmbers, ivec2((gl_VertexID % 128) * 3 + k, gl_VertexID / 128), 0); }

// Round an eye that is only light the embers part, and close over it when she blinks
vec2 parted(vec2 p) {
  if (uEyes != OF_LIGHT) return p;
  for (int k = 0; k < 2; k++) {
    vec4 eye = uEye[k], t = fold(.5, k);
    float wide = eye.y - eye.x, high = (t.z - t.y) * .5, open = (1. - .9 * uLid[k]) * ease(.70, 1., uWake);
    vec2 middle = vec2((eye.x + eye.y) * .5, eye.z + (t.y + t.z) * .5), hole = vec2(.62 * wide, 1.25 * high + .012 * uHer);
    vec2 d = (p - middle) / hole;
    float r = max(length(d), .02);
    p = middle + d / r * pow(r * r * r + open, 1. / 3.) * hole;
  }
  return p;
}
// When an ember comes while she wakes, 0 to 1: her shoulders first, then her hair, her face last. The wave runs against
// the way she looks: what lies behind her head comes last. own: its own small delay
float comes(vec2 p, vec4 R, float own) {
  float face = exp(-dot(p - uFace, p - uFace) / sq(.62 * uHer));
  float order = mix(mix(.45 * R.w, .30 + .35 * R.w, R.y), .92, face) + .14 * (own - .5);
  return clamp(order - .16 * dot(uLooks, clamp((p - uFace) / uHer, -1.5, 1.5)) * (1. - face), 0., 1.);
}

void main() {
  vec4 A = texel(0), B = texel(1), C = texel(2);
  vec2 p = A.xy;
  vec3 s = C.yzw;
  float loose = C.x, near;
  vec4 R = relief(p);
  vec2 q = parted(p) + mimic(p, A.w);
  float lit = sun(p, R);

  // each hangs in the air for itself, and what is around her head is stirred while she thinks
  float hangs = .0025 + .024 * loose + .010 * uDoes.y * R.y;
  q += uHer * uFree * hangs * vec2(sin(uTime * (.35 + .5 * s.y) + 6.283 * s.x), cos(uTime * (.3 + .5 * s.z) + 6.283 * s.y));
  // the loose ones are carried off, burn out, and another glows up where they were
  float goes = ease(.12, .5, loose) * uFree, age = fract(uTime / (6. + 8. * s.y) + s.z), run = ease(.25, 1., age);
  vec2 flies = uWind * (.22 + .55 * s.x) * run * run + .05 * run * vec2(sin(age * 9. + s.x * 6.3), cos(age * 7. + s.y * 6.3));
  q += goes * uHer * flies;
  float burns = mix(1., ease(0., .18, age) * (1. - ease(.68, 1., age)), goes);
  burns *= 1. + .20 * uFree * sin(uTime * (.9 + 1.3 * s.x) + 6.283 * s.y);
  // her voice is a breath that goes through them
  float voice = voiceAt(way(p));
  vec2 away = p - uHeart;
  q += uFree * voice * uHer * (.007 + .04 * loose) * away / max(length(away), 1.) * (.4 + 1.2 * s.x);
  vec2 o = pose(q, R, (s.x - .5) * uHer * (.02 + .55 * loose), near);

  // out of the bed of coals, up through the heat, dim until it has arrived
  float there = ease(0., 1., (uWake - mix(.04, .64, comes(p, R, s.z))) / .32);
  if (there < 1.) {
    float x = (s.x + s.y - 1.) * 1.25 + .10 * sin(s.z * 40.);
    float heap = .46 + .10 * (s.x - .5) * (1. - .6 * x * x) - .16 * exp(-x * x * 3.5) * s.z;
    vec2 bed = uBed + uHer * vec2(x, heap);
    float coal = (.22 + .16 * sin(uTime * (.5 + .6 * s.y) + 6.283 * s.z) + .10 * uBody.x) * partAt(uHeart);
    if (uDay > .5) {
      // ink does not fly: what lies there as ash fades at once, and then she is where she belongs
      float lies = 1. - ease(0., .06, uWake);
      o = there < .12 ? bed : o;
      near = there < .12 ? 1. : near;
      burns = there < .12 ? coal * lies : burns * there * ease(.12, .3, there);
    } else {
      vec2 heat = sin(3.1416 * there) * vec2(.22 * sin(6.283 * s.z + there * 6.), -.10 - .30 * s.x);
      o = mix(bed, o, ease(0., 1., there)) + uHer * heat;
      burns = mix(burns, coal, 1. - ease(.72, 1., there));
      near = mix(1., near, there);
    }
  }

  vec3 light = B.rgb * B.a * burns * lit;
  if (uDay < .5) light = glow(light + (B.rgb * .6 + .4) * shine(p) * (.12 + .60 * B.a) * burns, p, R, voice);
  float r = A.z * uScale * near, wide = max(r, .62);
  hot = B.a * burns * min(lit, 1.3);
  // very small she gathers her light, or there would be nothing left of her
  float gathers = sq(1. + uGathers * ease(.22, .05, uScale));
  float g = min(1., r * r / (wide * wide) * gathers);
  c = vec4(light * g, B.a * burns * g * (uDay > .5 ? lit : 1.));
  reach = uDay > .5 ? 3.2 : mix(3., 6.5, ease(.30, .60, hot)); // only the bright ones have a glow around them
  gl_PointSize = 2. * reach * wide;
  gl_Position = max(max(light.r, light.g), light.b) < .004 ? vec4(9.) : place(o);
}`;

  const LOOKS = `
flat in vec4 c;
flat in float hot, reach;
out vec4 o;
void main() {
  vec2 d = (gl_PointCoord * 2. - 1.) * reach;
  float r = dot(d, d), core = exp(-.5 * r);
  if (uDay > .5) {
    float a = clamp(exp(-.5 * r * .8) * 1.5, 0., 1.) * ease(0., .5, c.a);
    vec3 fleck = c.rgb * c.rgb * mix(.30, .62, ease(.55, 1., c.a)) / max(sq(c.a), .05);
    o = ink(mix(vec3(1.), fleck, a * .92), uPaper);
    return;
  }
  vec3 k = c.rgb * core;
  k = mix(k, vec3(max(max(k.r, k.g), k.b)), .42 * core * core * ease(.6, 1.1, hot)); // the middle of a hot one is white
  float around = exp(-r * .10) * ease(reach * reach, reach * reach * .47, r) * ease(3., 4.5, reach);
  o = vec4(k + c.rgb * .11 * hot * around, 0.);
}`;

  /** How much more light an ember gathers where she is very small, and for how many of them: a crowd is bright enough by
   *  itself, and would burn to a white spot without a face in it. */
  const GATHERS = 2.2;
  const FOR = 5000;

  function sparksOf(desk, { table, wind, count, all }) {
    const { gl } = desk;
    const program = desk.program(PLACE, LOOKS, 'embers');
    const embers = desk.texture({ ...table, as: 'rgba32f', smooth: false });
    /** detail: 0 everything, 1 without the dust, 2 the brighter two thirds of them. */
    const shown = [all, count, round(count * 0.7)];
    return (view, { detail }) => {
      const u = desk.wear(program, view);
      desk.bind(u, 'uEmbers', embers);
      gl.uniform2fv(u.uWind, wind);
      gl.uniform1f(u.uGathers, GATHERS * min(1, FOR / count));
      gl.drawArrays(gl.POINTS, 0, shown[detail] ?? shown[2]);
    };
  }

  Object.assign(window.Matter.own, { sparksOf });
})();
