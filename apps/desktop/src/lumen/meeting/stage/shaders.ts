// The four pictures the stage is made of, one shader each (ADR 0113): the ground of lines with the oval, how a
// living form lies on it, the light that spills over, and the last step onto the screen. Positions are in her
// world (camera.ts) unless a name says px. Colours come from colours.ts, never from here.

/** Shared: lines at an even distance, her voice travelling through them, and the pointer that lifts them. */
const LINES = `
uniform vec2 res, cam;
uniform float unit;
uniform float pitch, row;
uniform float heard[40];
uniform vec3 pointer;
uniform vec2 mouth;

// how much of a line is here. f counts lines, each runs where its fraction is a half; w is its share of the
// distance, cap its widest in px. Where lines lie closer than px, an even grey takes their place.
float lineAt(float f, float w, float cap) {
  float a = max(fwidth(f), 1e-5);
  float across = abs(fract(f) - .5) / a;
  float wide = min(w * .5 / a, cap * .5);
  float line = 1. - smoothstep(wide - .6, wide + .6, across);
  return mix(line, w, smoothstep(.40, 1.05, a));
}
// one of them always runs along \`row\`, where the string is
float count(float y, float up) { return ((y - cam.y + up) * unit + res.y * .5 - row) / pitch + .5; }

float voiceAt(float i) {
  if (i < 0. || i >= 38.) return 0.;
  int a = int(i);
  return mix(heard[a], heard[a + 1], fract(i));
}
float voiceFrom(vec2 q) { return voiceAt(length((q - mouth) * vec2(.8, 1.)) * .95); }
float push(vec2 q) {
  vec2 d = q - mouth, e = q - pointer.xy;
  float r = length(d * vec2(.8, 1.));
  float v = voiceFrom(q) * exp(-r * .045);
  return -v * .24 * (d.y / (abs(d.y) + 2.5)) + pointer.z * .24 * exp(-dot(e, e) * .035);
}
float down(float a, float b, float x) { return 1. - smoothstep(a, b, x); }
// how far a point is from an ellipse, about right near its edge
float fromOval(vec2 p, vec2 r) {
  float k = length(p / r);
  return k * (k - 1.) / max(length(p / (r * r)), 1e-4);
}`;

export const GROUND = `#version 300 es
precision highp float;
precision highp int;
${LINES}
uniform float paper;
uniform vec3 bg, line, low, high, yoursLow, yoursHigh, ovalColour, tipColour;
uniform vec2 thick;
uniform float fan, eyes, field, below, stringY;
uniform vec4 oval;                        // middle, half width, half height
uniform float ovalShows, ovalWidth, ovalDone, asMark, crest;
uniform sampler2D relief;                 // height, presence, brightness, and what of it is yours
uniform vec4 picture;                     // middle, half width, half height
uniform float rise, sun, made;
uniform vec3 from;                        // where light falls on it from
uniform vec4 words;                       // middle, half width, half height
uniform float veil;
uniform float opened;                     // the window of another light
uniform vec3 otherBg, otherLine;
out vec4 o;

void main() {
  vec2 q = (gl_FragCoord.xy - .5 * res) / unit + cam;
  float px = 1. / unit;
  bool ink = paper > .5;
  float fanned = max(fan, .004), u = (q.y - eyes) / fanned;

  // the picture the lines can rise into: every point has a height, and light falls on it
  vec2 at = (q - picture.xy) / picture.zw;
  vec4 point = vec4(0);
  float there = 0., bright = 0.;
  if (rise > .002 && abs(at.x) < 1. && abs(at.y) < 1.) {
    vec2 uv = at * .5 + .5, one = 1. / vec2(textureSize(relief, 0));
    point = texture(relief, uv);
    float edge = down(.86, 1., abs(at.x)) * down(.86, 1., abs(at.y));
    point.r *= edge;
    vec2 step_ = 4. * picture.zw * one;
    vec2 slope = vec2(
      texture(relief, uv + vec2(one.x, 0)).r - texture(relief, uv - vec2(one.x, 0)).r,
      texture(relief, uv + vec2(0, one.y)).r - texture(relief, uv - vec2(0, one.y)).r) / step_;
    vec3 n = normalize(vec3(-slope * rise * picture.w, 1.)), l = normalize(from);
    float lit = max(0., dot(n, l)), shine = pow(max(0., dot(n, normalize(l + vec3(0, 0, 1)))), 24.);
    there = point.g * edge * smoothstep(0., .6, rise);
    bright = clamp(.03 + (.70 * lit * lit + .35 * shine) * point.b, 0., 1.);
    // light falls on it as far as it is worked out; from there on every line is a thin one
    bright = mix(ink ? .84 : .13, bright, down(made - .05, made + .05, uv.x * 1.1 - .05));
  }

  // the lines
  float f = count(u + eyes, push(q) * fan + .62 * point.r * rise * picture.w);
  float voice = voiceFrom(q);
  vec2 e = q - pointer.xy;
  float a = lineAt(f, .05, 9.) * .5 * (1. + voice * 1.5 + pointer.z * 1.1 * exp(-dot(e, e) * .03));
  float side = abs(gl_FragCoord.x / res.x - .5) * 2.;
  a *= down(34., 60., abs(u)) * field * smoothstep(0., .05, fan)
     * mix(1., .30, smoothstep(.35, 1., side)) * mix(1., below, down(-.6, .6, q.y - stringY));

  // the picture is drawn by their width: thick where light falls, on paper where shade does
  float yours = point.a * sun;
  bright = mix(bright * mix(1., .30, point.a), min(1., bright * .72 + .30), yours);
  float dark = 1. - bright;
  float drawn = lineAt(f, mix(thick.x, thick.y, ink ? dark : bright), 9.);
  vec3 drawnColour = mix(
    mix(low, high, ink ? dark : smoothstep(.1, .8, bright)),
    mix(yoursLow, yoursHigh, ink ? dark : smoothstep(.1, .9, bright)), yours);
  vec3 c = mix(bg, mix(mix(line, high, clamp(voice * .6, 0., .5)), drawnColour, there), clamp(mix(a, drawn, there), 0., 1.));

  // a little light where she is
  vec2 g = (q - oval.xy) / oval.zw;
  float middle = dot(g, g);
  c += (ink ? vec3(.030) : line * .085) * field * exp(-middle * .85);

  // the window: it opens from the line, and behind it is the light she lives in
  vec2 p = q - oval.xy;
  if (opened > .001) {
    vec2 r = vec2(oval.z - .62, (oval.w - .62) * opened);
    c = mix(c, otherBg + otherLine * (a * .55 + .07 * exp(-middle * 1.6)), down(-.7 * px, .7 * px, fromOval(p, r)));
  }

  // the oval, drawn as far as she is decided: from the left end of the line, over the top, and back below
  float d = fromOval(p, oval.zw);
  float round_ = atan(p.y / oval.w, -p.x / oval.z) / 6.28318;
  round_ = round_ < 0. ? round_ + 1. : round_;
  float done = down(-.004, .004, round_ - ovalDone);
  float stroke = down(-.7 * px, .7 * px, abs(d) - ovalWidth * .5 * px);
  vec2 v = abs(q - words.xy) - words.zw;
  stroke *= 1. - .94 * veil * down(-.2, 1.3, max(v.x, v.y));
  float dash = smoothstep(.40, .50, abs(fract(round_ * 96.) - .5) * 2.);
  float tip = done * smoothstep(-.03, 0., round_ - ovalDone) * step(.001, ovalDone) * step(ovalDone, .999);
  vec3 ovalNow = mix(mix(ovalColour, high, asMark), tipColour, tip * (1. - asMark));
  c = mix(c, ovalNow, clamp(stroke * mix(dash * .55, 1., done) * ovalShows, 0., 1.));
  float glow = tip * ovalShows * .35 * exp(-abs(d) * 2.2);
  if (ink) c = mix(c, ovalColour, glow * .7);
  else c += glow * mix(vec3(.5), tipColour, .6);

  // the rays of her voice, from the crown outwards
  float over = round_ * 2.;
  if (over < 1. && crest > .001) {
    float s = abs(over - .5) * 2., loud = voiceAt(s * 30.);
    float long_ = .35 + .9 * pow(1. - s, 1.5) + 2.6 * loud * (1. - .5 * s);
    float ray = lineAt(over * 92., .13, unit * .10) * smoothstep(.45, .55, d) * down(.35 + long_, .55 + long_, d) * down(.80, 1., s) * crest;
    c = mix(c, ovalColour, clamp(ray * (.35 + .9 * loud), 0., 1.));
  }
  o = vec4(c, 1.);
}`;

/** A living form on the ground: where she ends, and what steps back for words and pictures. */
export const LAY = `#version 300 es
precision highp float;
uniform sampler2D her;
uniform vec2 res, cam;
uniform float unit;
uniform vec4 frame;                       // where her picture lies, px from the top left: x, y, width, height
uniform vec2 cut;                         // the two heights between which she fades into the ground
uniform float bust, gain, alpha;
uniform vec4 window_;                     // the window of another light: middle, half width, half height
uniform vec4 picture;                     // the picture in the lines, and how far she opens for it
uniform float open;
uniform vec4 words;                       // px from the bottom left: left, bottom, right, top
uniform float veil, ratio;
out vec4 o;

void main() {
  vec4 c = texelFetch(her, ivec2(gl_FragCoord.xy), 0);
  vec2 w = (gl_FragCoord.xy - .5 * res) / unit + cam;
  c.rgb *= gain;
  if (bust > .5) {
    vec2 q = (vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) - frame.xy) / frame.zw;
    c *= smoothstep(-.34, -.22, q.x) * (1. - smoothstep(1.22, 1.34, q.x)) * smoothstep(-.2, -.1, q.y);
    c *= smoothstep(cut.x, cut.y, w.y);
  }
  if (open > 0.) {
    vec2 z = (w - picture.xy) / picture.zw;
    c *= 1. - open * (1. - smoothstep(.52, 1.18, length(vec2(z.x, z.y * (z.y < 0. ? .72 : 1.)))));
  }
  if (window_.w > 0.) {
    vec2 g = w - window_.xy;
    float k = length(g / window_.zw), d = k * (k - 1.) / max(length(g / (window_.zw * window_.zw)), 1e-4);
    c *= 1. - smoothstep(-.7, .7, d * unit);
  }
  vec2 far = max(abs(gl_FragCoord.xy - (words.xy + words.zw) * .5) - (words.zw - words.xy) * .5, 0.) / (13. * ratio);
  o = c * (1. - .86 * veil * exp(-dot(far, far))) * alpha;
}`;

/** Nine steps in one direction. What is darker than \`least\` does not spill. */
export const SPILL = `#version 300 es
precision highp float;
uniform sampler2D from;
uniform vec2 res, way;
uniform float least;
out vec4 o;
const float SHARE[5] = float[](.227, .1945, .1216, .054, .0162);
void main() {
  vec3 c = vec3(0);
  for (int i = -4; i <= 4; i++) c += max(texture(from, gl_FragCoord.xy / res + way * float(i)).rgb - least, 0.) * SHARE[abs(i)];
  o = vec4(c, 1.);
}`;

/** Light that spills over, corners that fall back, and a grain so fine that no colour shows as a band. */
export const FINISH = `#version 300 es
precision highp float;
uniform sampler2D stage, near, far;
uniform vec2 res;
uniform float paper, spill, corners, time;
uniform vec3 bg;
out vec4 o;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec2 u = gl_FragCoord.xy / res;
  vec3 c = texture(stage, u).rgb;
  bool ink = paper > .5;
  if (!ink) c += (texture(near, u).rgb * .75 + texture(far, u).rgb * 1.1) * spill;
  float v = 1. - smoothstep(.25, .95, length((u - .5) * vec2(1., .9)) * 1.25);
  // on paper only what is bright falls back, or the ink in the corners would fade
  if (ink) v = mix(1., v, smoothstep(.3, .75, dot(c, vec3(.333))));
  c = mix(mix(bg, vec3(ink ? .90 : 0.), ink ? .10 : .55), c, mix(1., v, corners));
  o = vec4(c + (grain(gl_FragCoord.xy + fract(time) * 61.) - .5) / 110., 1.);
}`;
