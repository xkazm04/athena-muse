// The head behind her embers, when the face was drawn as a dim plane: a ball with brow, nose and lips, computed from
// where they are, lit from her heart below, from the side and by her eyes. It hides what lies behind it.
(function () {
  'use strict';

  /** Fields of the net it is drawn on. */
  const [ACROSS, DOWN] = [28, 36];
  const DIM = 0.22;

  const PLACE = `
out vec2 p;
void main() {
  float near;
  vec2 u = vec2(gl_VertexID % ${ACROSS + 1}, gl_VertexID / ${ACROSS + 1}) / vec2(${ACROSS}., ${DOWN}.);
  p = uFace + (u * 2. - 1.) * vec2(.86, 1.16) * uHer;
  gl_Position = place(pose(p + mimic(p, p.y > uMouth.z ? 1. : -1.), relief(p), -.03 * uHer, near));
}`;

  const LOOKS = `
uniform vec3 uAxis; // the middle between her eyes, that of her mouth, and which way she looks
in vec2 p;
out vec4 o;
// 0 in the middle of her head, 1 at its rim
float rim(vec2 h) { return sq(h.x / .72) + sq((h.y + .04) / (h.y < 0. ? 1.10 : .86)); }
float hill(vec2 p) {
  vec2 h = (p - uFace) / uHer;
  float down = (p.y - uEye[0].z) / uHer, t = clamp((p.y - uEye[0].z) / (uMouth.z - uEye[0].z), 0., 1.), r = rim(h);
  float aside = (p.x - mix(uAxis.x, uAxis.y, t)) / uHer - uAxis.z * .14 * ease(0., .8, t);
  float z = r < 1. ? .62 * sqrt(1. - r) : 0.;
  z += .15 * exp(-sq(aside / (.055 + .07 * max(down, 0.)))) * ease(-.10, .42, down) * ease(.56, .46, down); // nose
  z += .035 * exp(-sq((down + .17) / .06)) * exp(-sq((p.x - uAxis.x) / uHer / .42)); // brow
  for (int k = 0; k < 2; k++) z -= .07 * exp(-sq((p.x - uIris[k].x) / (.17 * uHer)) - sq((p.y - uIris[k].y) / (.10 * uHer)));
  float wide = uMouth.y - uMouth.x, m = (p.x - (uMouth.x + uMouth.y) * .5) / wide, v = (p.y - uMouth.z) / wide;
  z += (.030 * exp(-sq((v + .13) / .10)) + .040 * exp(-sq((v - .15) / .11))) * exp(-sq(m / .42)); // lips
  return z - .030 * exp(-sq((v - .34) / .08)) * exp(-sq(m / .35));
}
void main() {
  vec2 h = (p - uFace) / uHer;
  float r = rim(h), e = .012 * uHer;
  if (r >= 1.) discard;
  vec2 x = vec2(e, 0.), y = vec2(0., e);
  vec3 n = uHead * normalize(vec3(hill(p - x) - hill(p + x), hill(p - y) - hill(p + y), .024));
  float below = max(dot(n, normalize(vec3(.05, .80, .55))), 0.);
  float side = pow(max(dot(n, normalize(vec3(uSun.x * 1.3, -.35, .25))), 0.), 2.), edge = pow(1. - clamp(n.z, 0., 1.), 3.);
  float a = sq(ease(1., .25, r)) * ease(.62, .92, uWake) * partAt(p);
  float l = .30 * below * below + .55 * side * (1. - .5 * edge) + .10;
  l *= 1. + 3.2 * voiceAt(way(p) * .6) + .10 * uBody.x;
  for (int k = 0; k < 2; k++) { vec2 d = (p - uIris[k].xy) / uHer; l += .55 * exp(-dot(d, d) / .030) * (1. - .8 * uLid[k]); }
  if (uDay > .5) {
    vec3 shade = mix(vec3(.55), uHue, .35);
    o = ink(mix(vec3(1.), shade, a * ${DIM} * 1.3 * (1. - min(l * 1.6, 1.))), uPaper);
  } else o = vec4(uHue * l * a * ${DIM}, a * .6);
}`;

  /** The corners of a net of fields, two triangles each. */
  function netOf(across, down) {
    const corners = [];
    for (let y = 0; y < down; y++)
      for (let x = 0; x < across; x++) {
        const [a, b] = [y * (across + 1) + x, (y + 1) * (across + 1) + x];
        corners.push(a, a + 1, b, b, a + 1, b + 1);
      }
    return new Uint16Array(corners);
  }

  function headOfHers(desk, { her }) {
    const { gl } = desk;
    const program = desk.program(PLACE, LOOKS, 'the dim plane');
    const corners = netOf(ACROSS, DOWN);
    const net = desk.net(corners);
    return (view) => {
      gl.uniform3f(desk.wear(program, view).uAxis, her.eyesX, her.mouthX, her.yaw);
      gl.bindVertexArray(net);
      gl.drawElements(gl.TRIANGLES, corners.length, gl.UNSIGNED_SHORT, 0);
    };
  }

  Object.assign(window.Matter.own, { headOfHers });
})();
