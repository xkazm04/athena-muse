// eclipse: the first second of light after an eclipse, and it has a face.
// All her light is counted as exposure (E, colour = 1 - exp(-E)): layers of light add up as real light does, and every layer can be made brighter or darker without its colours going wrong.
// Layers are laid over each other with 1-(1-a)(1-b), which is exactly the sum of their exposures; nothing has to be drawn twice. What she is made of (all of it is measured in her picture, see prep/):
//   contour   one line from the jaw over chin, nose bridge, forehead, the diamond and the globe down to the throat: a white core and a gold glow, by formula
//   corona    1223 strands as real curves, and a soft veil between them. They hang on the ring; one slow stream carries their waves outwards
//   face      her skin, mixed from two registered pictures (little light, much light) by the place and the strength of the sun; eyes, lids and lips move in it; the gold dust are real points
//   sun       a place behind the globe. It wanders a little: the ring gets thicker where it comes near, the diamond travels, her face gets more light or less
(function () {
// Her inner life: what a moment of signals does to her. The night and the day share it, so she wakes, breathes, speaks and thinks in the same way in both.
// S0, mx, my: the diamond on her outline · AG: the three arcs · off: how far the diamond sits beside the outline
function life({ Kit, noise, S0, mx, my, AG, off }) {
    const { mix, clamp, smooth } = Kit, U = new Float32Array(48), AT = new Float32Array(12);
    const Z = {}, clear = () => { Object.assign(Z, { t: 0, ts: 0, tl: 0, calm: 1, yaw: 0, pitch: 0, roll: 0, ly: 0, lp: 0, lr: 0, ux: 0, uy: 0, S: 1, dia: 0, glare: 0, think: 0, hear: 0, turn: [0, 0, 0], arcs: 0, planets: 0, detail: 0, at: [260.3, 411], you: [1, .6, .7], voice: 0 }); U.fill(0); U.set([1, 1, 1, 1], 32); U.set([1, 1, 0, 0], 36); U.set([1, 1, 0, 0], 40); U[31] = .62; U[18] = 1; U[19] = S0; }; clear();
    const D2 = Math.PI / 180, up = (dt, r) => 1 - Math.exp(-dt * r);
    // a colour of the person that is not lost in gold: amber turned to rose
    const YOU = [247 / 255, 166 / 255, 196 / 255];

    function live(s) {
      const dt = s.dt, w = s.wake, fixed = window.ECLIPSE_STILL ? 0 : 1 /* prep/flat.mjs measures her at rest */, wind = (s.calm ? .12 : 1) * fixed; if (w === 0 && Z.t > 3600) Z.t = Z.ts = Z.tl = 0; /* nobody sees it: she is asleep */ Z.t += dt; const t = Z.t;
      Z.think += (s.think - Z.think) * up(dt, 6); Z.hear += (s.hear.on - Z.hear) * up(dt, 5); Z.voice += (s.voice.loud * s.voice.on - Z.voice) * up(dt, 9);
      Z.ts += dt * wind * 1.25 * (1 - .55 * Z.hear) * (1 + .25 * s.voice.on); Z.tl += dt * (s.calm ? .4 : 1) * (1 - .3 * Z.hear);
      const breath = (noise(t * .23, 31) * .5 + Math.sin(t * .98 + .8 * noise(t * .11, 5)) * .5) * (s.calm ? .5 : 1) * fixed;
      Z.yaw = s.head.yaw * D2 * .55 + Z.hear * .035; Z.pitch = s.head.pitch * D2 * .5; Z.roll = s.head.roll * D2 * .55; const l = up(dt, 2.2); Z.ly += (Z.yaw - Z.ly) * l; Z.lp += (Z.pitch - Z.lp) * l; Z.lr += (Z.roll - Z.lr) * l;
      // the sun: a slow walk of a few points, stronger with her breath and with every syllable
      const ux = noise(t * .09, 41) * 3.2 * wind + Z.think * 5 * noise(t * .16, 43) - s.head.yaw * .25 * fixed, uy = noise(t * .08, 47) * 3 * wind + Z.think * 5 * noise(t * .14, 45); Z.ux += (ux - Z.ux) * up(dt, 4); Z.uy += (uy - Z.uy) * up(dt, 4);
      const flare = s.voice.on * (Z.voice * .22 + s.voice.beat * .06); Z.S = 1 + breath * .045 + flare - Z.hear * .06; const shift = clamp(-(Z.ux * -.62 + Z.uy * .78) * 1.6, -14, 14) + Z.think * 5;
      // waking: the rim swells at one point, the diamond breaks out, light pours along the rim, her face rises, the corona unfurls, last the eyes open
      const swell = smooth(0, .17, w), burst = smooth(.12, .27, w), over = burst * (1 + .55 * Math.exp(-(((w - .29) / .07) ** 2))), run = smooth(.165, .68, w) * 2300, face_ = smooth(.26, .80, w), hair = smooth(.34, 1, w), form = smooth(.10, .40, w), sleep = 1 - smooth(.21, .36, w);
      Z.glare = over * (1 + breath * .05 + flare * .8 - Z.think * .28) + swell * (1 - burst) * .10; Z.dia = S0 + shift; const i = Math.floor(Z.dia), f = Z.dia - i, px = mix(mx(i), mx(i + 1), f), py = mix(my(i), my(i + 1), f), qx = 517 + 340.5 * Math.cos(-2.415 + shift * 2 / 340.5), qy = 641.3 + 340.5 * Math.sin(-2.415 + shift * 2 / 340.5); Z.at[0] = mix(qx, px + off[0], form); Z.at[1] = mix(qy, py + off[1], form) - breath * 2 * (1 - form);
      { const a = Z.yaw, x = Z.at[0] + a * 46 - 445, y = Z.at[1] - Z.pitch * 40 - 1130, c = Math.cos(Z.roll), q = Math.sin(Z.roll), rx = 445 + x * c - y * q, ry = 1130 + x * q + y * c - breath * 1.7; Z.at[0] = mix(Z.at[0], rx, form); Z.at[1] = mix(Z.at[1], ry, form); }
      // the mouth: small, and really shut on m, b and p
      const m = s.mouth, open = 29 * Math.pow(m.open, .64) * smooth(0, .07, m.open) * (1 - .2 * m.wide) * (1 + .12 * m.round);
      const ring = (.62 + .13 * breath) * sleep;
      U.set([Z.ts, Z.tl, wind * (1 - .5 * Z.hear), breath, Z.yaw, Z.pitch, Z.roll, 0, Z.ly, Z.lp, Z.lr, Z.hear, open, 1 + .075 * m.wide * (1 - .4 * m.press) - .2 * m.round, m.press * (1 - m.open), Z.voice, Z.ux, Z.uy, Z.S, Z.dia, run, face_, hair, form, s.voice.on, s.voice.loud, s.voice.beat, 0, Z.think, Z.hear, s.hear.loud, ring, s.parts.mind, s.parts.eyes, s.parts.voice, s.parts.tone, s.parts.hear, s.parts.draw, s.light.dusk, 0, s.eyes.left, s.eyes.right, s.eyes.x, s.eyes.y, YOU[0], YOU[1], YOU[2], s.brow]);
      // thinking: the thin arcs become orbits. Afterwards they glide on to where they were
      const sp = [.52, -.38, .30]; for (let k = 0; k < 3; k++) { let a = Z.turn[k]; const v = sp[k] * Z.think * (s.calm ? .4 : 1); a += v * dt; if (s.think < .5) { const goal = Math.round(a / (2 * Math.PI) + Math.sign(sp[k]) * .15) * 2 * Math.PI; a += (goal - a) * up(dt, .9 * (1 - Z.think)); if (Math.abs(goal - a) < 1e-4) a = 0; } Z.turn[k] = a; }
      Z.arcs = smooth(.62, 1, w) * (1 + .5 * Z.think) * mix(.25, 1, s.parts.mind); Z.planets = smooth(.1, .8, Z.think) * smooth(.6, 1, w); const pa = [-1.05, 3.35, 2.35]; for (let k = 0; k < 3; k++) { const a = pa[k] + Z.turn[k], g = AG; AT[k * 4] = g[k * 4] + g[k * 4 + 2] * Math.cos(a); AT[k * 4 + 1] = g[k * 4 + 1] + g[k * 4 + 2] * Math.sin(a); AT[k * 4 + 2] = Z.planets * (k === 1 ? .8 : 1); }
    }
    return { Z, U, AT, live, clear };
}

(window.AVATAR = window.AVATAR || {}).eclipse = {
  w: 1122, h: 1402, picture: 'eclipse', lights: ['night', 'dusk', 'day'], line: 641,
  face: [390, 700, 330], sign: [517, 655, 400], eyes: [[243, 641, 48, 24], [452, 612, 78, 30]], mouth: [340, 858],
  data: ['data/strands.js'], only: { night: ['face', 'strong', 'closed', 'small', 'star', 'numbers'].map(n => 'data/' + n + '.js'), day: ['face', 'strong', 'closed', 'small', 'hair', 'numbers'].map(n => 'data/day-' + n + '.js') },
  async make(gl, { data, Kit, look, noise, random, deep }) {
    if (look === 'day') return day(gl, { data, Kit, noise, random, deep });
    const { mix, clamp, smooth } = Kit;
    // ---------- unpack ----------
    const raw = await Kit.bytes(data.numbers, true), hl = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))), base = 4 + hl;
    const F = n => { const [o, h, w] = head[n]; return { h, w, d: new Float32Array(raw.slice(base + o, base + o + h * w * 4).buffer) }; }, B = n => { const [o, h, w, c] = head[n]; return { h, w, c, d: raw.subarray(base + o, base + o + h * w * c) }; };
    const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer), half = v => { f32[0] = v; const x = u32[0], s = x >> 16 & 0x8000, e = (x >> 23 & 255) - 112, m = x >> 13 & 0x3ff; return e <= 0 ? s : e >= 31 ? s | 0x7c00 : s | e << 10 | m; };
    const field = (w, h, ch, get) => { const a = new Uint16Array(w * h * ch); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) a[i++] = half(get(x, y, c)); return Kit.texture(gl, { w, h, as: ['', 'r16f', 'rg16f', '', 'rgba16f'][ch], data: a }); };
    const [face, strong, closed, small, star] = await Promise.all(['face', 'strong', 'closed', 'small', 'star'].map(k => Kit.image(gl, data[k], { mips: k === 'face' || k === 'strong' })));
    const main = F('main'), neck = F('neck'), glow = F('glow').d, rays = F('rays'), rayT = F('rayT'), near = F('near'), far = F('far'), part = F('part'), dust = F('dust'), dep = B('depth'), sdf = B('sdf'), side = B('side'), hue = B('hue'), air = B('air');
    const tDepth = field(dep.w, dep.h, 1, (x, y) => dep.d[y * dep.w + x] / 255), tSdf = field(sdf.w, sdf.h, 1, (x, y) => (sdf.d[y * sdf.w + x] - 128) / 4), tSide = field(side.w, side.h, 1, (x, y) => (side.d[y * side.w + x] / 255) ** 2 * 1.2), tHue = field(hue.w, hue.h, 4, (x, y, c) => c < 3 ? hue.d[(y * hue.w + x) * 3 + c] / 255 * 2 : 1), tAir = field(air.w, air.h, 4, (x, y, c) => { if (c > 2) return 1; const v = (air.d[(y * air.w + x) * 3 + c] - 128) / 127; return Math.sign(v) * v * v * 1.6; });
    const NX = near.h, FX = far.h, tLids = field(NX, 2, 4, (x, y, c) => { const t = y ? far : near, i = Math.min(x, t.h - 1); return c < 3 ? t.d[i * 3 + c] - 600 : 0; }), PX = part.h, tPart = field(PX, 1, 1, x => part.d[x] - 850), tRay = field(56, rays.h, 4, (x, y, c) => c < 3 ? rayT.d[y * 168 + x * 3 + c] : 1);
    const S0 = head.diamond, NM = main.h, mx = i => main.d[clamp(i, 0, NM - 1) * 10], my = i => main.d[clamp(i, 0, NM - 1) * 10 + 1], LIPS = (() => { let b = 0, d = 1e9; for (let i = 0; i < S0; i++) { const q = Math.hypot(mx(i) - 266, my(i) - 866); if (q < d) { d = q; b = i; } } return b; })();

    // ---------- what all her parts share ----------
    // U0: time of the stream, time of the light, strength of the waves, breath · U1 yaw, pitch, roll now · U2 the same a moment ago, w: how far the corona draws in · U3 mouth: opening in points, width, pressed, light of the voice in the mouth
    // U4 sun: x, y (points off its place), strength, place of the diamond on the contour · U5 waking: light on the contour (points from the diamond), light on the face, corona, shape (0 ring .. 1 her)
    // U6 voice on, loud, beat, small on the screen · U7 think, hear, hear loud, light of the sleeping ring · U8 mind, eyes, voice, tone · U9 hear, draw, dusk, footprint of a pixel · U10 lids left, right, gaze x, y · U11 colour of the person, brow
    const HER = `precision highp float;precision highp int;uniform vec4 U[12];uniform highp sampler2D HIST,PART,DEPTH,SDF;
float hash1(float n){uint x=uint(int(n))*1597334673u;x^=x>>15;x*=2246822519u;x^=x>>13;return float(x)*(2./4294967295.)-1.;}
float n1(float x,float s){float i=floor(x),f=x-i;f=f*f*f*(f*(f*6.-15.)+10.);i+=floor(s*911.)*37.;return mix(hash1(i),hash1(i+1.),f);}
vec2 g2(vec2 i){float a=hash1(i.x*157.+i.y*7919.)*3.14159;return vec2(cos(a),sin(a));}
float gn(vec2 p){vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);return 1.5*mix(mix(dot(g2(i),f),dot(g2(i+vec2(1,0)),f-vec2(1,0)),u.x),mix(dot(g2(i+vec2(0,1)),f-vec2(0,1)),dot(g2(i+vec2(1,1)),f-vec2(1,1)),u.x),u.y);}
float said(float s){return s>1.56?0.:textureLod(HIST,vec2((s*40.+.5)/64.,.25),0.).r;}float ear(float s){return s>1.56?0.:textureLod(HIST,vec2((s*40.+.5)/64.,.75),0.).r;}
float bump(vec2 p,vec2 c,vec2 r){p=(p-c)/r;return exp(-dot(p,p));}
float inside(vec2 p){return textureLod(SDF,(p/2.)/vec2(${sdf.w}.,${sdf.h}.),0.).r;}
const vec2 GL=vec2(516.95,641.34);const float GR=340.5;const vec3 GOLD=vec3(1.36,.93,.56);\n`;
    const MOUTH = `float parting(float x){return 850.+textureLod(PART,vec2((clamp(x,270.,424.)-270.+.5)/${PX}.,.5),0.).r;}
float gap(float x){float t=clamp((x-283.)/128.,0.,1.);return min(1.,3.6*pow(t,.80)*pow(1.-t,1.12));}
const float UP=.30;
vec2 lips(vec2 p){if(U[3].x+U[3].z+abs(U[3].y-1.)<.002||p.x<150.||p.x>640.||p.y<760.||p.y>1110.)return p;float y=p.y-parting(p.x),x=p.x-300.,O=U[3].x;
float B=exp(-pow((p.x-322.)/118.,2.)),down=y>=0.?(1.-UP)*O*mix(gap(p.x),.80*B,smoothstep(0.,40.,y))*(1.-smoothstep(975.,1085.,p.y)*smoothstep(-6.,30.,y)):-UP*O*gap(p.x)*exp(y/13.)*smoothstep(-52.,-18.,y);
p.x+=x*(U[3].y-1.)*exp(-y*y/760.)*(x<0.?1.-smoothstep(16.,36.,-x):1.-smoothstep(115.,215.,x));p.y+=down;p.y-=y*.30*U[3].z*exp(-y*y/130.)*smoothstep(-26.,-10.,x)*(1.-smoothstep(98.,130.,x));return p;}\n`;
    const BODY = MOUTH + `float seg(vec2 p,vec2 a,vec2 b){vec2 d=b-a;p-=a;return length(p-d*clamp(dot(p,d)/dot(d,d),0.,1.));}
float away(vec2 p){return max(0.,min(length(p-GL)-GR,min(seg(p,vec2(720.,955.),vec2(470.,1130.)),seg(p,vec2(470.,1130.),vec2(200.,1300.)))));} // how far from her outline
float depthAt(vec2 p){float d=textureLod(DEPTH,(p/6.)/vec2(${dep.w}.,${dep.h}.),0.).r;return 330.*max(0.,d-.22)*smoothstep(0.,70.,inside(p));}
vec2 turned(vec2 p,float z,float d){float f=smoothstep(1300.,1000.,p.y)/(1.+pow(d/520.,2.)),l=smoothstep(0.,330.,d);vec3 a=mix(U[1].xyz,U[2].xyz,l)*f;vec2 N=vec2(445.,1130.);p+=vec2(a.x*46.+sin(a.x)*z,-a.y*40.-sin(a.y)*z);p-=N;float c=cos(a.z),s=sin(a.z);p=N+vec2(p.x*c-p.y*s,p.x*s+p.y*c);p.y-=U[0].w*1.7*smoothstep(1420.,1050.,p.y);return p;}
vec2 sway(vec2 p,float d){float t=U[0].x,A=U[0].z*(1.4+.052*min(d,850.))*smoothstep(0.,70.,d);vec2 q=vec2((p.x-t*50.)/430.,p.y/270.);float a=gn(q),b=gn(q*2.13+vec2(-t*.10,7.3))*min(1.,170./max(d,1.)+.12),c=gn(vec2((p.x-t*66.)/680.,p.y/900.+3.7));return vec2(.30*b,1.)*A*(.80*a+.36*b+1.25*c);}
vec2 unfurl(vec2 p,float d,float w){if(w>=1.)return p;float h=smoothstep(1240.,960.,p.y),r=d,u=smoothstep(0.,1.,(w*2100.-r*.8)/1050.);u=mix(1.,u,h);vec2 v=p-GL;float R=length(v),th=(1.-u)*min(r,900.)/GR*.42,k=mix((GR+(R-GR)*.34)/max(R,1.),1.,u);float c=cos(th),s=sin(th);return GL+vec2(v.x*c-v.y*s,v.x*s+v.y*c)*k;}
vec2 outer(vec2 p){float d=away(p);vec2 q=unfurl(p,d,U[5].z);q+=sway(p,d);q=mix(q,p+(q-p)*.6,U[2].w);q.x-=U[2].w*d*.16*smoothstep(0.,160.,d);q.y-=U[2].w*d*.05*smoothstep(0.,160.,d)*sign(q.y-GL.y)*smoothstep(0.,200.,abs(q.y-GL.y));return turned(q,0.,d);}
float hairPart(vec2 p){return mix(U[9].y,U[9].x,smoothstep(1160.,1020.,p.y));}\n`;
    const dusk = `uniform mat3 WARM;vec4 lit(vec3 e){return vec4(1.-exp(-(WARM*e)),0.);}\n`;
    const programs = {}, P = (n, vs, fs) => programs[n] = Kit.program(gl, '#version 300 es\n' + vs, '#version 300 es\n' + fs, n);

    // ---------- the veil between the strands ----------
    const VX = 72, VY = 66;
    P('air', `${HER}${Kit.GLSL.place}${BODY}out vec2 p;out float g;void main(){p=vec2(gl_VertexID%${VX},gl_VertexID/${VX})*vec2(${(1700 / (VX - 1)).toFixed(4)},${(1540 / (VY - 1)).toFixed(4)})+vec2(-80.,-60.);float d=away(p),w=U[5].z;g=smoothstep(0.,1.,(w*2300.-d*1.25-120.)/900.)*(1.+.22*n1(d/210.-U[0].y*.42,.37)*U[0].z)*(1.+.7*U[6].x*said(.30+d/2100.))*mix(.2,1.,hairPart(p))*U[4].z;gl_Position=place(outer(p));}`,
      `${HER}${dusk}${Kit.GLSL.cubic}in vec2 p;in float g;uniform sampler2D AIR;out vec4 o;void main(){vec2 s=vec2(${air.w}.,${air.h}.);vec3 e=texCubic(AIR,(p+vec2(80.,60.))/4./s,s).rgb;o=lit(e*mix(min(vec3(g),1.),vec3(g),step(0.,e)));}`);
    // ---------- the strands ----------
    P('strands', `${HER}${Kit.GLSL.place}${BODY}layout(location=0)in vec2 a;layout(location=1)in vec2 amp;layout(location=2)in float way;layout(location=3)in vec2 own;layout(location=4)in vec2 before;layout(location=5)in vec2 after;layout(location=6)in float way0;layout(location=7)in float way2;layout(location=8)in float stem;
uniform sampler2D HUE;out float d;out vec4 A;out vec3 h;
vec2 here(vec2 p,float w){vec2 q=outer(p);float t=U[0].x,k=min(w,900.);q.y+=U[0].z*(.35+.010*k)*n1(w/330.-t*.22+own.x*9.,own.y)*smoothstep(0.,40.,w);return q;}
void main(){vec2 p=a*2730.625-200.,p0=before*2730.625-200.,p2=after*2730.625-200.;float w=way*4095.94;if(way0*4095.94>w+.01||abs(way0*4095.94-w)>60.)p0=2.*p-p2;if(way2*4095.94<w-.01||abs(way2*4095.94-w)>60.)p2=2.*p-p0;
vec2 q=here(p,w),q0=here(p0,w-7.),q2=here(p2,w+7.),t=normalize(q2-q0+1e-5),n=vec2(t.y,-t.x);
float F=U[5].z*2700.-w-160.*own.x,g=smoothstep(0.,1050.,F);g=mix(g*g,1.,smoothstep(.9,1.,U[5].z));
g*=1.+U[0].z*(.44*n1(w/230.-U[0].y*.75+own.x*13.,own.y)+.16*n1(w/70.-U[0].y*.9+own.y*31.,own.x));
float late=abs(stem*${NM}.-${LIPS}.)*2./2900.+w/2300.;g*=1.+1.25*U[6].x*said(late);g*=mix(.2,1.,hairPart(p))*U[4].z;g*=1.-.22*U[7].x*smoothstep(0.,300.,w)*(.5+.5*n1(w/400.-U[0].y*.2,own.x));
g*=1.-.55*U[7].y*smoothstep(60.,900.,w)*(.3+.7*own.x);
A=vec4(amp*amp*8.*g,0.,0.);vec2 v=vec2(.25,1.96),e=v+U[9].w;A.xy*=sqrt(v/e);A.zw=.5/e;float R=3.1*sqrt(e.y);if(A.y<.004)R=3.1*sqrt(e.x);d=(gl_VertexID&1)==1?R:-R;h=textureLod(HUE,(clamp(p,vec2(0.),vec2(1118.,1390.))/17.)/vec2(${hue.w}.,${hue.h}.),0.).rgb;h=mix(h,vec3(1.3,.93,.6),smoothstep(1100.,1300.,p.x)*.6);if(max(A.x,A.y)<.0015)d=0.;gl_Position=place(q+n*d);}`,
      `${HER}${dusk}in float d;in vec4 A;in vec3 h;out vec4 o;void main(){o=lit(h*(A.x*exp(-d*d*A.z)+A.y*exp(-d*d*A.w)));}`);
    // ---------- her skin, lids, eyes and lips ----------
    const MW = 89, MH = 115, BX = [172, 290, 704, 914];
    P('face', `${HER}${Kit.GLSL.place}${BODY}out vec2 p;void main(){int i=gl_VertexID>>1;p=vec2(${BX[0]}.+float(i)*8.,${BX[1]}.+float((gl_VertexID&1)+gl_InstanceID)*8.);gl_Position=place(turned(p,depthAt(p),0.));}`,
      `${HER}${dusk}${MOUTH}${Kit.GLSL.cubic}${Kit.GLSL.noise.split('\n').slice(0, 1).join('\n')}
in vec2 p;uniform sampler2D FACE,STRONG,CLOSED,SMALL,LIDS,SIDE;uniform float px,fine;out vec4 o;
vec3 E(vec3 c){return -log(1.-min(c,.9965));}
const vec2 O=vec2(${BX[0]}.,${BX[1]}.),Z=vec2(${BX[2]}.,${BX[3]}.);
float M=0.; // how much of the strong light
vec3 skin(vec2 q){vec2 u=(q-O+.5)/Z;vec3 a;if(fine>.5){vec3 c=max(texCubic(FACE,u,Z).rgb,0.);a=E(clamp(c+(c-textureLod(FACE,u,1.).rgb)*.58,0.,1.));}else a=E(texture(FACE,u).rgb);return M>.004?mix(a,E(texture(STRONG,u).rgb)*vec3(.95,1.,1.03),M):a;}
vec3 shut(vec2 q,int k){vec2 s=vec2(192.,200.),c=k==0?clamp(q-vec2(358.,556.),vec2(1.),vec2(188.,114.)):clamp(q-vec2(184.,592.),vec2(1.),vec2(110.,82.))+vec2(0.,116.);return E(texture(CLOSED,(c+.5)/s).rgb)*(1.+.9*M);}
vec3 iris(vec2 q,int k){vec2 s=vec2(200.,64.),c=k==0?clamp(q-vec2(429.,576.),vec2(0.),vec2(52.)):clamp(q-vec2(229.,614.),vec2(0.),vec2(44.))+vec2(56.,0.);return E(max(texCubic(SMALL,(c+.5)/s,s).rgb,0.));}
void eye(vec2 q,int k,vec4 box,float s,inout vec3 e){if(q.x<box.x||q.x>box.y||q.y<box.z||q.y>box.w)return;float n=k==0?${NX}.:${FX}.,x=clamp(q.x-(k==0?372.:205.),0.,n-1.);vec3 t=textureLod(LIDS,vec2((x+.5)/${NX}.,k==0?.25:.75),0.).rgb+600.;
float border=smoothstep(box.x,box.x+14.,q.x-(k==0?0.:22.))*smoothstep(box.y,box.y-14.,q.x)*smoothstep(box.z,box.z+12.,q.y)*smoothstep(box.w,box.w-12.,q.y);
float tail=k==0?smoothstep(488.,522.,q.x):0.,L=clamp(s+(1.-s)*(.16*max(0.,-U[10].w)-.05*max(0.,U[10].w)),0.,1.),y=mix(t.x,t.z,L),d=q.y-y,H=k==0?46.:34.,up=smoothstep(-H,-3.,d);
float w=smoothstep(.12,.92,s);
vec3 lid=skin(q-vec2(0.,(y-t.x)*up));if(w>0.)lid=mix(lid,shut(q-vec2(0.,(y-t.z)*up),k),w*border); // the lid with its line of light, carried down
vec3 b=skin(q-vec2(0.,(y-t.x)*tail*(1.-smoothstep(4.,18.,d))));float open=(1.-tail)*smoothstep(.6,2.2,q.y-t.x)*smoothstep(.6,2.2,t.y-q.y); // under it: ball and iris, and the rim of the lower lid, which stays where it is
if(open>0.&&s<1.){vec2 g=k==0?vec2(U[10].z*10.5,-U[10].w*5.5):vec2(U[10].z*8.,-U[10].w*5.);vec3 i=iris(q-g,k);float sh=smoothstep(0.,9.,d);b+=i*open*(1.+.35*U[6].x*U[3].w)*(.12+.88*U[8].y)*mix(1.,.45+.55*sh,min(1.,s*4.));}
if(s>.6)b=mix(b,shut(vec2(q.x,max(q.y,t.z+4.5)),k),max(smoothstep(.62,.95,s),.0)*border);b=mix(lid,b,smoothstep(1.6,2.6,d));
e=mix(e,b,step(.001,border)*smoothstep(0.,.25,border));}
void main(){vec2 q=p;float hole=0.,v=0.,G=0.,edge=0.;
if(p.x>200.&&p.x<560.&&p.y>780.&&p.y<1090.&&U[3].x+U[3].z+abs(U[3].y-1.)>.002){float x=300.+(p.x-300.)/U[3].y,y0=parting(x);G=U[3].x*gap(x);float a=y0-UP*G,b=y0+(1.-UP)*G,s=p.y>y0?1.:-1.;
for(int k=0;k<5;k++){vec2 t=q;t.y=s>0.?max(t.y,parting(t.x)+.01):min(t.y,parting(t.x)-.01);q=t-(lips(t)-p);}q.y=s>0.?max(q.y,parting(q.x)+.01):min(q.y,parting(q.x)-.01);
float W=.7+.4*px;hole=smoothstep(-W,W,p.y-a)*smoothstep(-W,W,b-p.y)*smoothstep(.3,2.2,G);v=clamp((p.y-a)/max(b-a,.5),0.,1.);edge=smoothstep(1.,5.,G)*exp(-pow((p.y-b-1.1)/(1.1+.4*px),2.));}
float S=inside(q);if(S<-1.5)discard;q.y+=U[11].w*(6.*bump(q,vec2(440.,528.),vec2(120.,34.))+5.*bump(q,vec2(228.,572.),vec2(50.,26.)));vec2 u=(q/6.)/vec2(${dep.w}.,${dep.h}.);const vec2 f=vec2(1./${dep.w}.,1./${dep.h}.);vec2 N=vec2(textureLod(DEPTH,u-vec2(f.x,0.),0.).r-textureLod(DEPTH,u+vec2(f.x,0.),0.).r,textureLod(DEPTH,u-vec2(0.,f.y),0.).r-textureLod(DEPTH,u+vec2(0.,f.y),0.).r)*12.;N/=sqrt(1.+dot(N,N));
float r=length(q-vec2(318.,862.)),far=length(q-vec2(260.,411.));
float V=U[6].x*said(r/1500.)*(exp(-r*r/62000.)*1.05+.16),wake=smoothstep(0.,1.,(U[5].y*1.55-far/900.)/.5);
float parts=1.;if(U[8].x+U[8].y+U[8].z+U[8].w<3.999){float a=smoothstep(560.,470.,q.y),b=bump(q,vec2(243.,640.),vec2(80.,52.))+bump(q,vec2(452.,612.),vec2(110.,60.)),c=bump(q,vec2(330.,880.),vec2(130.,110.))+.01,d=smoothstep(960.,1060.,q.y);parts=mix(.27,1.,(a*U[8].x+b*U[8].y+c*U[8].z+d*U[8].w)/(a+b+c+d));}
float sun=dot(N,U[4].xy)*.055,L=(U[4].z+sun*(1.-.5*U[7].x)+U[0].w*.05);
L*=1.-U[7].x*(.38+.22*gn(q/260.+vec2(U[0].y*.16,-U[0].y*.11)));M=clamp((L-1.)*.9+V*.62+U[6].z*U[6].x*.05,0.,.85)*wake;L=min(L,1.);
vec3 e=skin(q);if(px>1.15&&q.y>555.&&q.y<680.&&q.x<550.){vec3 A=vec3(0.),e1;for(int j=0;j<5;j++){vec2 t=q+vec2(j%2==0?-.2:.2,(float(j)-2.)*.25)*px;e1=e;eye(t,0,vec4(362.,546.,560.,668.),U[10].y,e1);eye(t,1,vec4(${BX[0]}.,294.,596.,674.),U[10].x,e1);A+=(1.-exp(-e1))*(j==2?.28:j==1||j==3?.23:.13);}e=E(A);} // small: a lid's line is thinner than a pixel, so it is looked at five times
else{eye(q,0,vec4(362.,546.,560.,668.),U[10].y,e);eye(q,1,vec4(${BX[0]}.,294.,596.,674.),U[10].x,e);}
if(hole>0.){vec3 deep=GOLD*(.012+(.11+.16*U[3].w)*v*v*v);e=mix(e,deep,hole);}e+=GOLD*edge*(.10+.30*U[3].w)*smoothstep(410.,330.,q.x)*(1.-hole);
if(U[6].w>.01)e+=GOLD*U[6].w*1.5*(bump(q,vec2(452.,611.),vec2(48.,13.))*(1.-U[10].y)+.7*bump(q,vec2(245.,643.),vec2(32.,13.))*(1.-U[10].x)); // at the size of an icon an eye is one bright place
e*=L*wake*wake*parts;
float R=textureLod(SIDE,u,0.).r,k=U[7].y*(.22+1.15*U[7].z);e+=R*sqrt(R)*1.1*k*vec3(1.12,.58,.56)*(.35+.65*wake);
if(px<.8)e*=1.+(hash(floor(gl_FragCoord.xy))-.5)*.10*smoothstep(.8,.5,px); // grain at the size of the screen
float cover=smoothstep(-.6*px-.2,.6*px+.4,S)*smoothstep(1178.,1120.,p.y)*smoothstep(0.,260.,U[5].x*.72-length(p-vec2(260.,411.)));vec3 c=lit(e).rgb;o=vec4(c*cover,cover*smoothstep(.1,.9,U[5].w));}`);
    // ---------- gold dust ----------
    P('dust', `${HER}${Kit.GLSL.place}${BODY}layout(location=0)in vec4 a;layout(location=1)in float b;out vec3 c;out float s;void main(){vec2 p=a.xy,q=lips(p);float far=length(p-vec2(260.,411.)),w=smoothstep(0.,1.,(U[5].y*1.55-far/900.)/.5),r=fract(a.x*7.31+a.y*3.17),r2=fract(a.x*1.73+a.y*9.1);
float glint=1.+U[0].z*(.75*n1(U[0].y*.55*(.6+.8*r)+r2*50.,r)+.9*(U[4].x*cos(r*6.283)+U[4].y*sin(r*6.283))*.12);float l=length(p-vec2(318.,862.));glint+=U[6].x*said(l/1500.)*(1.6*r2)*exp(-l*l/90000.);
float sg=sqrt(a.w*a.w*uTo.z*uTo.z+.10);s=.5/(sg*sg);float A=a.z*max(0.,glint)*a.w*a.w*uTo.z*uTo.z/(sg*sg)*w*w*min(U[4].z,1.4)*(1.-.4*U[7].x);A*=1.-min(1.,smoothstep(.05,.5,U[10].y)*smoothstep(0.,.3,bump(p,vec2(445.,600.),vec2(92.,44.)))+smoothstep(.05,.5,U[10].x)*smoothstep(0.,.3,bump(p,vec2(243.,632.),vec2(54.,40.))));A*=smoothstep(-.05,.1,inside(p))*mix(.27,1.,p.y<560.?U[8].x:U[8].y);c=A*vec3(1.22,.97,b);gl_PointSize=ceil(sg*6.);gl_Position=A<.004?vec4(2.,2.,2.,1.):place(turned(q,depthAt(p),0.));}`,
      `${HER}${dusk}in vec3 c;in float s;out vec4 o;void main(){vec2 d=(gl_PointCoord-.5)*ceil(6.*sqrt(.5/s));o=lit(c*exp(-dot(d,d)*s));}`);
    // ---------- the contour ----------
    P('rim', `${HER}${Kit.GLSL.place}${BODY}layout(location=0)in vec4 a;layout(location=1)in vec4 n;layout(location=2)in vec4 g;layout(location=3)in vec4 i;uniform float neck,ring;out float d;out vec4 C,OUT,IN;out vec2 reach;
void main(){float s=n.z,k=ring,m=ring;bool out_=(gl_VertexID&1)==1;vec2 p=a.xy,c=n.xy,q=lips(p);
q=turned(q,0.,0.);vec2 r=GL+c*GR;r.y-=U[0].w*2.;q=mix(q,r,m);
vec2 nor=normalize(mix(a.zw,c,m));float f=U[9].w;
float way=neck>.5?${S0}.*2.+(s-60.)*2.:abs(s-U[4].w)*2.,F=U[5].x-way,W=smoothstep(0.,180.,F)+1.3*smoothstep(0.,40.,F)*exp(-pow((F-40.)/90.,2.))*(1.-smoothstep(.55,.95,U[5].z));
float sun=dot(nor,U[4].xy)*.075,late=neck>.5?(80.+s)*2./2900.+.05:abs(s-${LIPS}.)*2./2900.,V=U[6].x*said(late),mouth_=neck>.5?0.:exp(-pow((s-${LIPS}.)/46.,2.));
W*=1.-ring;float glowW=W*smoothstep(0.,380.,F);W*=neck>.5?mix(smoothstep(.05,.7,U[5].z),1.,smoothstep(190.,95.,s)):s<70.?mix(smoothstep(.2,.8,U[5].y),1.,smoothstep(20.,70.,s)):1.;
float parts=mix(.27,1.,neck>.5?U[8].w:mix(mix(mix(U[8].z,U[8].y,smoothstep(${LIPS + 40}.,${LIPS + 130}.,s)),U[8].x,smoothstep(${S0 - 130}.,${S0 - 50}.,s)),U[9].x,smoothstep(${S0 + 200}.,${S0 + 420}.,s)));
float G=W*max(.12,(U[4].z+sun))*(1.+.75*V+.55*mouth_*V+.25*U[6].z*U[6].x*mouth_)*parts;
float rest=U[7].w*k*(1.-smoothstep(-300.*min(1.,U[5].x/90.),40.,F)),wide=pow(max(G,.05),.30);
C=vec4(g.x*G+rest*1.05,0.,0.,0.);float sg=mix(.95,g.y*wide,smoothstep(0.,.6,W*parts));float v=sg*sg,e=v+f+U[6].w*1.5;C.x*=sqrt(v/e)*(1.+U[6].w*1.6);C.y=.5/e;
float H=G*(W>0.?glowW/max(W,1e-3):0.);OUT=vec4(g.z*G,g.w*H,i.x*H,0.)*(1.+.5*V);IN=vec4(i.y*G,i.z*H,i.w*H,0.);OUT.xy+=vec2(.0,.10)*rest;OUT.z+=.055*rest;IN.y+=.06*rest;
float ro=max(3.2*sqrt(e),OUT.z>.002?70.:OUT.y>.002?28.:12.),ri=max(3.2*sqrt(e),IN.z>.002||m>.01?70.:IN.y>.002?28.:0.);C.z=ring>.5?0.:U[7].y*(.10+.62*U[7].z)*smoothstep(-.15,.85,nor.x)*smoothstep(${S0 + 60}.,${S0 + 200}.,s+neck*-999.)*W;reach=mix(vec2(floor(n.w),fract(n.w)*100.),vec2(70.),m);ro=min(ro,max(reach.x,3.*sg));ri=min(ri,max(reach.y,3.*sg));d=out_?ro:-ri;gl_Position=place(q+nor*d);}`,
      `${HER}${dusk}in float d;in vec4 C,OUT,IN;in vec2 reach;out vec4 o;void main(){float so=1./(1.+exp(-d/.35)),x=max(d,0.),y=max(-d,0.);vec3 e=vec3(1.16,.98,.80)*C.x*exp(-d*d*C.y);
float cut=(1.-smoothstep(.45*reach.x,reach.x,x))*(1.-smoothstep(.45*reach.y,reach.y,y));e+=GOLD*cut*(so*(OUT.x*exp(-x/2.2)+OUT.y*exp(-x/6.)+OUT.z*exp(-x/16.))+(1.-so)*(IN.x*exp(-y/2.2)+IN.y*exp(-y/6.)+IN.z*exp(-y/16.)));e+=vec3(1.12,.58,.56)*C.z*cut*(so*exp(-x/9.)*.6+(1.-so)*exp(-y/20.));o=lit(e);}`);
    // ---------- diamond: glow and rays; the two stars at her lashes ----------
    P('glare', `${HER}${Kit.GLSL.place}uniform vec2 at;out vec2 q;void main(){q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*190.;gl_Position=place(at+q);}`, `${HER}${dusk}in vec2 q;uniform vec3 G[4];uniform float g;out vec4 o;void main(){float r=length(q)/mix(.55,1.,min(1.,g));vec3 e=G[0]*exp(-r/4.5)+G[1]*exp(-r/8.)+G[2]*exp(-r/14.)+G[3]*exp(-r/25.);e+=GOLD*U[6].w*2.5*exp(-r/30.);o=lit(e*g*smoothstep(190.,130.,length(q)));}`);
    P('ray', `${HER}${Kit.GLSL.place}uniform vec2 at;uniform vec4 R[${rays.h}];uniform float g,turn;out vec2 q;flat out int k;out float s,len;void main(){k=gl_InstanceID;vec4 r=R[k];float a=r.x+turn,sh=n1(U[0].y*.62+float(k)*3.7,.31)*U[0].z;len=(1.+.13*sh+.30*(g-1.))*(.25+.75*min(g,1.));s=(1.+.22*sh)*g;vec2 c=vec2(gl_VertexID&1,(gl_VertexID>>1)*2-1);float w=3.2*sqrt(1.+U[9].w);q=vec2(c.x*r.z*1.15*len,c.y*w);vec2 t=vec2(cos(a),sin(a));gl_Position=place(at+t*q.x+vec2(-t.y,t.x)*(q.y+r.y*1.));}`,
      `${HER}${dusk}in vec2 q;in float s,len;flat in int k;uniform sampler2D RAY;out vec4 o;void main(){float u=q.x/len,w=.62+.5*exp(-u/45.),v=w*w,e=v+U[9].w;vec3 a=texture(RAY,vec2((u/4.+.5)/56.,(float(k)+.5)/${rays.h}.)).rgb;o=lit(a*s*sqrt(v/e)*exp(-q.y*q.y*.5/e)*smoothstep(0.,6.,u));}`);
    P('star', `${HER}${Kit.GLSL.place}${BODY}uniform float which;out vec2 u;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1),p;float s=which<.5?U[10].y:U[10].x;if(which<.5){p=vec2(508.,558.)+c*64.;u=(vec2(104.,0.)+c*64.)/vec2(200.,64.);}else{p=vec2(180.,616.)+c*48.;u=c;}vec2 k=which<.5?vec2(530.,590.):vec2(212.,640.);vec2 b=turned(k,depthAt(k),0.)-k;gl_Position=place(p+b+(which<.5?vec2(3.,10.):vec2(1.,13.))*s);}`,
      `${HER}${dusk}in vec2 u;uniform sampler2D S;uniform float g;out vec4 o;void main(){vec3 c=texture(S,u).rgb;o=lit(-log(1.-min(c,.996))*g);}`);
    // ---------- the thin arcs: orbits ----------
    const ARC = ['top', 'left', 'low'].map(n => ({ g: F('arcg_' + n).d, t: F('arc_' + n) })), AN = 220, AW = 430, tArc = field(AW, 3, 4, (x, y, c) => { const t = ARC[y].t, i = x / (AW - 1) * (t.h - 1), a = Math.floor(i), b = Math.min(t.h - 1, a + 1); return mix(t.d[a * 4 + c], t.d[b * 4 + c], i - a); });
    P('arc', `${HER}${Kit.GLSL.place}uniform vec4 G[3];uniform vec4 T;uniform vec2 E[3];out float d;out vec3 e;out float s;uniform sampler2D ARC;void main(){int k=gl_InstanceID;vec4 g=G[k];float u=float(gl_VertexID>>1)/${AN - 1}.,da=k==0?T.x:k==1?T.y:T.z;float a0=E[k].x,a1=E[k].y,a=radians(mix(a0,a1,u))+da;vec4 t=textureLod(ARC,vec2((u*${AW - 1}.+.5)/${AW}.,(float(k)+.5)/3.),0.);float w=2.6*sqrt(1.+U[9].w*1.4);d=(gl_VertexID&1)==1?w:-w;vec2 n=vec2(cos(a),sin(a));e=t.yzw*T.w;s=.42;float v=s+U[9].w;e*=sqrt(s/v);s=.5/v;gl_Position=place(g.xy+n*(g.z+t.x*exp(-da*da)+d));}`,
      `${HER}${dusk}in float d,s;in vec3 e;out vec4 o;void main(){o=lit(e*exp(-d*d*s));}`);
    P('planet', `${HER}${Kit.GLSL.place}uniform vec4 at[3];out vec2 q;out float g;void main(){vec4 a=at[gl_InstanceID];q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*22.;g=a.z;gl_Position=place(a.xy+q);}`, `${HER}${dusk}in vec2 q;in float g;out vec4 o;void main(){float r=dot(q,q),e=1.6+U[9].w;vec2 c=abs(q);o=lit(g*(vec3(7.)*exp(-r/(2.*e))*1.6/e+GOLD*(.55*exp(-sqrt(r)/3.2)+.5*exp(-c.x/5.-c.y*c.y*1.2)+.5*exp(-c.y/5.-c.x*c.x*1.2))*smoothstep(22.,12.,sqrt(r))));}`);

    // ---------- buffers ----------
    const sraw = await Kit.bytes(data.strands, true), sd = new DataView(sraw.buffer, sraw.byteOffset), ns = sd.getUint32(0, true), np = sd.getUint32(4, true); let o = 8; const cnt = new Uint16Array(sraw.slice(o, o + ns * 2).buffer); o += ns * 2;
    const u16 = () => { const r = new Uint16Array(np); let v = 0; for (let i = 0; i < np; i++) { v = v + (sraw[o + i] | sraw[o + np + i] << 8) & 65535; r[i] = v; } o += np * 2; return r; }, u8 = () => { const r = new Uint8Array(np); let v = 0; for (let i = 0; i < np; i++) { v = v + sraw[o + i] & 255; r[i] = v; } o += np; return r; };
    const sx = u16(), sy = u16(), sw = u16(), a0 = u8(), a1 = u8(), st = u8(), SZ = 12, sb = new ArrayBuffer((np * 2 + 4) * SZ), s16 = new Uint16Array(sb), s8 = new Uint8Array(sb), R = random(5), idx = [], upto = new Uint32Array(ns + 1); { let k = 0; for (let l = 0; l < ns; l++) { const r1 = R() * 255 | 0, r2 = R() * 255 | 0; for (let i = 0; i < cnt[l]; i++, k++) for (let c = 0; c < 2; c++) { const v = k * 2 + c, b = (v + 2) * SZ; s16[b / 2] = sx[k]; s16[b / 2 + 1] = sy[k]; s16[b / 2 + 2] = sw[k]; s8[b + 6] = a0[k]; s8[b + 7] = a1[k]; s8[b + 8] = r1; s8[b + 9] = r2; s8[b + 10] = st[k]; idx.push(v); } idx.push(0xffffffff); upto[l + 1] = idx.length; } }
    const bufs = [], keep = b => (bufs.push(b), b), vao = f => { const v = gl.createVertexArray(); gl.bindVertexArray(v); f(); gl.bindVertexArray(null); bufs.push(v); return v; }, attr = (i, n, t, nrm, z, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, nrm, z, off); }, elements = a => { const b = keep(gl.createBuffer()); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.STATIC_DRAW); };
    const bS = keep(Kit.buffer(gl, s8)), vS = vao(() => { gl.bindBuffer(gl.ARRAY_BUFFER, bS); const U = gl.UNSIGNED_SHORT, b = gl.UNSIGNED_BYTE, h = 2 * SZ; attr(0, 2, U, true, SZ, h); attr(1, 2, b, true, SZ, h + 6); attr(2, 1, U, true, SZ, h + 4); attr(3, 2, b, true, SZ, h + 8); attr(8, 1, b, true, SZ, h + 10); attr(4, 2, U, true, SZ, 0); attr(5, 2, U, true, SZ, 2 * h); attr(6, 1, U, true, SZ, 4); attr(7, 1, U, true, SZ, 2 * h + 4); elements(new Uint32Array(idx)); });
    const grid = new Uint16Array((VY - 1) * (VX * 2 + 1)); { let q = 0; for (let y = 0; y < VY - 1; y++) { for (let x = 0; x < VX; x++) { grid[q++] = y * VX + x; grid[q++] = (y + 1) * VX + x; } grid[q++] = 65535; } } const vA = vao(() => elements(grid)), empty = vao(() => { });
    const bD = keep(Kit.buffer(gl, dust.d)), vD = vao(() => { gl.bindBuffer(gl.ARRAY_BUFFER, bD); attr(0, 4, gl.FLOAT, false, 20, 0); attr(1, 1, gl.FLOAT, false, 20, 16); });
    // the contour: two corners per point. When she sleeps the same line is a perfect circle: jaw and chin lie on its lower half, the throat on what is left
    const line = (T, isMain) => { const n = T.h, a = new Float32Array(n * 2 * 16), D = T.d, X = i => D[clamp(i, 0, n - 1) * 10], Y = i => D[clamp(i, 0, n - 1) * 10 + 1], dia = isMain ? Math.atan2(my(S0) - 641.34, mx(S0) - 516.95) : 0; let last = 0; const ang = new Float32Array(n);
      if (isMain) { let leave = S0; for (let i = S0; i < n; i++) if (my(i) < 900 || mx(i) > 760) leave = i; let p = Math.atan2(my(S0) - 641.34, mx(S0) - 516.95); for (let i = S0; i <= leave; i++) { let q = Math.atan2(my(i) - 641.34, mx(i) - 516.95); while (q < p - 1) q += 2 * Math.PI; ang[i] = q; p = q; } const e = p, end = e + (n - 1 - leave) * 2 / 340.5; for (let i = leave + 1; i < n; i++) ang[i] = e + (i - leave) * 2 / 340.5; const from = dia, to = end - 2 * Math.PI; for (let i = 0; i < S0; i++) ang[i] = mix(to, from, i / S0); }
      // how far the glow may reach before it would fold over itself: outside positive, inside negative
      const N2 = new Float32Array(n * 2), sg = isMain ? 1 : -1, bend = new Float32Array(n * 2).fill(70); for (let i = 0; i < n; i++) { let tx = 0, ty = 0; for (let j = -5; j <= 5; j++) { const w = 6 - Math.abs(j), a = clamp(i + j, 1, n - 2); tx += w * (X(a + 1) - X(a - 1)); ty += w * (Y(a + 1) - Y(a - 1)); } const l = Math.hypot(tx, ty) || 1; N2[i * 2] = ty / l * sg; N2[i * 2 + 1] = -tx / l * sg; }
      for (let i = 0; i < n; i++) for (let j = Math.max(0, i - 45); j <= Math.min(n - 1, i + 45); j++) if (j !== i) { const ax = N2[i * 2], ay = N2[i * 2 + 1], bx = N2[j * 2], by = N2[j * 2 + 1], det = ax * by - ay * bx; if (Math.abs(det) < 1e-5) continue; const dx = X(j) - X(i), dy = Y(j) - Y(i), t = (dx * by - dy * bx) / det, side = t > 0 ? 0 : 1; bend[i * 2 + side] = Math.min(bend[i * 2 + side], Math.max(5, Math.abs(t) * .8)); }
      for (let e = 0; e < 2; e++) { const src = new Float32Array(n), f = new Float32Array(n); for (let i = 0; i < n; i++) { let m = 70; for (let j = Math.max(0, i - 8); j <= Math.min(n - 1, i + 8); j++) m = Math.min(m, bend[j * 2 + e]); src[i] = m; } for (let i = 0; i < n; i++) { let m = 0; for (let j = -8; j <= 8; j++) m += src[clamp(i + j, 0, n - 1)]; f[i] = m / 17; } for (let i = 0; i < n; i++) bend[i * 2 + e] = f[i]; }
      for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) a.set([X(i), Y(i), N2[i * 2], N2[i * 2 + 1], Math.cos(ang[i]), Math.sin(ang[i]), i, Math.round(bend[i * 2]) + bend[i * 2 + 1] / 100, D[i * 10 + 2], D[i * 10 + 3], D[i * 10 + 4], D[i * 10 + 5], D[i * 10 + 6], D[i * 10 + 7], D[i * 10 + 8], D[i * 10 + 9]], (i * 2 + c) * 16);
      const b = keep(Kit.buffer(gl, a)); return { n: n * 2, v: vao(() => { gl.bindBuffer(gl.ARRAY_BUFFER, b); for (let i = 0; i < 4; i++) attr(i, 4, gl.FLOAT, false, 64, i * 16); }) }; }, rimM = line(main, true), rimN = line(neck, false);

    // ---------- her state ----------
    const tHist = Kit.texture(gl, { w: 64, h: 2, as: 'r32f' }), hist = new Float32Array(128), RV = new Float32Array(rays.h * 4), AG = new Float32Array(12), AE = new Float32Array(6), warm = new Float32Array(9); for (let i = 0; i < rays.h; i++) RV.set([rays.d[i * 3], rays.d[i * 3 + 1], rays.d[i * 3 + 2], 0], i * 4); ARC.forEach((a, i) => { AG.set([a.g[0], a.g[1], a.g[2], 0], i * 4); AE.set([a.g[3], a.g[4]], i * 2); });
    gl.bindTexture(gl.TEXTURE_2D, tHist.t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.getExtension('OES_texture_float_linear') ? gl.LINEAR : gl.NEAREST);

    const { Z, U, AT, live, clear } = life({ Kit, noise, S0, mx, my, AG, off: [1.2, 1] }), reset = () => { clear(); warm.fill(0); warm[0] = warm[4] = warm[8] = 1; hist.fill(0); }; reset();
    function step(s) { live(s);
      const du = s.light.dusk; warm.set([1 + .02 * du, 0, 0, 0, 1 - .03 * du, 0, 0, 0, 1 - .14 * du]);
      for (let k = 0; k < 64; k++) { hist[k] = s.voice.hist[k]; hist[64 + k] = s.hear.hist[k]; } gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tHist.t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 2, gl.RED, gl.FLOAT, hist);
    }
    function draw(s, v) {
      const k = v.to[2], tiny = smooth(.24, .07, k), detail = Math.max(s.detail, k < .12 ? 2 : k < .3 ? 1 : 0); U[27] = tiny; U[39] = Math.max(0, .10 * (1 / (k * k) - 1)); /* what a pixel adds to the width of a line; at 1:1 the measured width has it already */
      const use = n => { const p = programs[n]; gl.useProgram(p.p); gl.uniform4fv(p.u.U, U); if (p.u.uRes) { gl.uniform2f(p.u.uRes, v.W, v.H); gl.uniform3f(p.u.uTo, v.to[0] + .5 * k, v.to[1] + .5 * k, k); } if (p.u.WARM) gl.uniformMatrix3fv(p.u.WARM, false, warm); if (p.u.HIST) Kit.bind(gl, p.u, 'HIST', 8, tHist); if (p.u.PART) Kit.bind(gl, p.u, 'PART', 9, tPart); if (p.u.DEPTH) Kit.bind(gl, p.u, 'DEPTH', 10, tDepth); if (p.u.SDF) Kit.bind(gl, p.u, 'SDF', 11, tSdf); return p.u; };
      let u; gl.enable(gl.BLEND); const light = () => gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR), solid = () => gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); light();
      if (U[22] > 0) { u = use('air'); Kit.bind(gl, u, 'AIR', 0, tAir); gl.bindVertexArray(vA); gl.drawElements(gl.TRIANGLE_STRIP, grid.length, gl.UNSIGNED_SHORT, 0); }
      if (Z.arcs > 0) { u = use('arc'); Kit.bind(gl, u, 'ARC', 0, tArc); gl.uniform4fv(u.G, AG); gl.uniform2fv(u.E, AE); gl.uniform4f(u.T, Z.turn[0], Z.turn[1], Z.turn[2], Z.arcs); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, AN * 2, 3); if (Z.planets > .01) { u = use('planet'); gl.uniform4fv(u.at, AT); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 3); } }
      if (U[22] > 0) { u = use('strands'); Kit.bind(gl, u, 'HUE', 0, tHue); gl.bindVertexArray(vS); gl.drawElements(gl.TRIANGLE_STRIP, upto[detail === 0 ? ns : detail === 1 ? Math.round(ns * .6) : Math.round(ns * .3)], gl.UNSIGNED_INT, 0); }
      if (U[23] > 0) { solid(); u = use('face'); Kit.bind(gl, u, 'FACE', 0, face); Kit.bind(gl, u, 'STRONG', 1, strong); Kit.bind(gl, u, 'CLOSED', 2, closed); Kit.bind(gl, u, 'SMALL', 3, small); Kit.bind(gl, u, 'LIDS', 4, tLids); Kit.bind(gl, u, 'SIDE', 5, tSide); gl.uniform1f(u.px, 1 / k); gl.uniform1f(u.fine, k > .85 && detail < 2 ? 1 : 0); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, MW * 2, MH); light(); }
      if (U[21] > 0 && k > .18 && detail < 2) { u = use('dust'); gl.bindVertexArray(vD); gl.drawArrays(gl.POINTS, 0, dust.h); }
      u = use('rim'); gl.uniform1f(u.neck, 0); gl.uniform1f(u.ring, 0); gl.bindVertexArray(rimM.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, rimM.n); if (U[31] > 0) { gl.uniform1f(u.ring, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, rimM.n); gl.uniform1f(u.ring, 0); } gl.uniform1f(u.neck, 1); gl.bindVertexArray(rimN.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, rimN.n);
      gl.bindVertexArray(empty); if (Z.glare > .001) { u = use('glare'); gl.uniform2f(u.at, Z.at[0], Z.at[1]); gl.uniform3fv(u.G, glow); gl.uniform1f(u.g, Z.glare); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); u = use('ray'); gl.uniform2f(u.at, Z.at[0], Z.at[1]); gl.uniform4fv(u.R, RV); gl.uniform1f(u.g, Z.glare); gl.uniform1f(u.turn, clamp((Z.dia - S0) * .002, -.05, .05)); Kit.bind(gl, u, 'RAY', 0, tRay); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rays.h); }
      const lash = smooth(.45, .8, U[21]) * mix(.2, 1, U[33]); if (lash > .01) for (const w of [0, 1]) { u = use('star'); Kit.bind(gl, u, 'S', 0, w ? star : small); gl.uniform1f(u.which, w); gl.uniform1f(u.g, lash); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    }
    return {
      step, draw, reset,
      where(what) { return { mouth: [340, 858 + U[12] * .2], eyes: [350, 626], heart: [440, 1130], crown: [Z.at[0], Z.at[1]] }[what]; },
      free() { Kit.drop(gl, face, strong, closed, small, star, tDepth, tSdf, tSide, tHue, tAir, tLids, tPart, tRay, tArc, tHist); for (const b of bufs) b instanceof WebGLBuffer ? gl.deleteBuffer(b) : gl.deleteVertexArray(b); for (const n in programs) gl.deleteProgram(programs[n].p); }
    };
  }
};

// ---------- her form for the day ----------
// The moon stays dark: globe, face and neck are a solid body (alpha 1), and inside it light shines as it does by night (exposure, colour = 1 - exp(-E)). Round it nothing glows.
// The corona is metal: how much light it takes from the paper (A, left over is exp(-A)) is added up on a sheet of its own and laid on the page in one step.
//   threads   the drawing of the corona, cut into 1223 ribbons along the night's strands. At rest their sum is the drawing, point for point; every ribbon hangs on the ring and moves for itself. "Gleam" pulls light and dark of a thread apart, so they shine without any glow
//   shape     how far a point is from her outline. Asleep that is a perfect disc, awake her profile; in between the light that runs along the rim turns one into the other
//   face      as by night: little and much light, lids, gaze, lips; the drawing without the image model's wormy grain, with a grain of the screen instead
async function day(gl, { data, Kit, noise, random, deep }) {
  const { mix, clamp, smooth } = Kit;
  const raw = await Kit.bytes(data['day-numbers'], true), hl = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))), base = 4 + hl;
  const F = n => { const [o, h, w] = head[n]; return { h, w, d: new Float32Array(raw.slice(base + o, base + o + h * w * 4).buffer) }; }, B = n => { const [o, h, w, c] = head[n]; return { h, w, c, d: raw.subarray(base + o, base + o + h * w * c) }; };
  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer), half = v => { f32[0] = v; const x = u32[0], s = x >> 16 & 0x8000, e = (x >> 23 & 255) - 112, m = x >> 13 & 0x3ff; return e <= 0 ? s : e >= 31 ? s | 0x7c00 : s | e << 10 | m; };
  const field = (w, h, ch, get) => { const a = new Uint16Array(w * h * ch); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < ch; c++) a[i++] = half(get(x, y, c)); return Kit.texture(gl, { w, h, as: ['', 'r16f', 'rg16f', '', 'rgba16f'][ch], data: a }); };
  const [face, strong, closed, small, hair] = await Promise.all(['face', 'strong', 'closed', 'small', 'hair'].map(k => Kit.image(gl, data['day-' + k], { mips: k !== 'closed' && k !== 'small' })));
  const main = F('main'), neck = F('neck'), glow = F('glow').d, rays = F('rays'), rayB = B('ray'), near = F('near'), far = F('far'), part = F('part'), dust = F('dust'), warp = F('warp'), C0 = F('star').d, BASE = Array.from(F('base').d), dep = B('depth'), side = B('side'), lash = B('lash'), sb_ = B('sdf');
  const sw_ = sb_.w, sh_ = sb_.h / 2, sdf = new Float32Array(sw_ * sh_); for (let y = 0; y < sh_; y++) { let v = 0; for (let x = 0; x < sw_; x++) { const i = y * sw_ + x; v = v + (sb_.d[i] | sb_.d[i + sw_ * sh_] << 8) & 65535; sdf[i] = v / 500 - 60; } }
  const tDepth = field(dep.w, dep.h, 1, (x, y) => dep.d[y * dep.w + x] / 255), tSdf = field(sw_, sh_, 1, (x, y) => sdf[y * sw_ + x]), tSide = field(side.w, side.h, 1, (x, y) => (side.d[y * side.w + x] / 255) ** 2 * 1.2), tLash = field(lash.w, lash.h, 4, (x, y, c) => c < 3 ? lash.d[(y * lash.w + x) * 3 + c] / 255 * 2 : 1);
  const NX = near.h, FX = far.h, tLids = field(NX, 2, 4, (x, y, c) => { const t = y ? far : near, i = Math.min(x, t.h - 1); return c < 3 ? t.d[i * 3 + c] - 600 : 0; }), PX = part.h, tPart = field(PX, 1, 1, x => part.d[x] - 850), tRay = field(224, rayB.h, 4, (x, y, c) => c < 3 ? rayB.d[(y * 224 + x) * 3 + c] / 255 * (rays.d[(y / 19 | 0) * 4 + 3] > .5 ? 5 : 2.4) - .1 : 1), tGlow = field(16, 1, 4, (x, y, c) => c < 3 ? glow[x * 3 + c] : 1);
  const S0 = head.diamond, NM = main.h, mx = i => main.d[clamp(i, 0, NM - 1) * 5], my = i => main.d[clamp(i, 0, NM - 1) * 5 + 1], nearest = (x, y, n = S0) => { let b = 0, d = 1e9; for (let i = 0; i < n; i++) { const q = Math.hypot(mx(i) - x, my(i) - y); if (q < d) { d = q; b = i; } } return b; }, LIPS = nearest(263.5, 866), JAW = nearest(neck.d[0], neck.d[1]), HW = hair.w, HH = hair.h, WB = .05, SIG = 3.3;
  const v3 = a => `vec3(${a.map(x => x.toFixed(5)).join()})`;

  // U0 .. U11 as by night (see above). V0: radius of the disc, its breath, how far the light has run, whether she still wakes · V1: the person's voice, calmed; small on the screen, size of a pixel in points, breath of the sleeping light
  const HER = `precision highp float;precision highp int;uniform vec4 U[12],V[2];uniform highp sampler2D HIST,PART,DEPTH,SDF;
float hash1(float n){uint x=uint(int(n))*1597334673u;x^=x>>15;x*=2246822519u;x^=x>>13;return float(x)*(2./4294967295.)-1.;}
float n1(float x,float s){float i=floor(x),f=x-i;f=f*f*f*(f*(f*6.-15.)+10.);i+=floor(s*911.)*37.;return mix(hash1(i),hash1(i+1.),f);}
vec2 g2(vec2 i){float a=hash1(i.x*157.+i.y*7919.)*3.14159;return vec2(cos(a),sin(a));}
float gn(vec2 p){vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);return 1.5*mix(mix(dot(g2(i),f),dot(g2(i+vec2(1,0)),f-vec2(1,0)),u.x),mix(dot(g2(i+vec2(0,1)),f-vec2(0,1)),dot(g2(i+vec2(1,1)),f-vec2(1,1)),u.x),u.y);}
float said(float s){return s>1.56?0.:textureLod(HIST,vec2((s*40.+.5)/64.,.25),0.).r;}
float bump(vec2 p,vec2 c,vec2 r){p=(p-c)/r;return exp(-dot(p,p));}
float inside(vec2 p){return textureLod(SDF,(p/2.+.5)/vec2(${sw_}.,${sh_}.),0.).r;}
const vec2 GL=vec2(516.95,641.34);const float GR=340.5;const vec3 GOLD=vec3(1.36,.98,.60),BASE=${v3(BASE)},PAPER=vec3(.95686,.94118,.90980);
float ahead(vec2 p){vec2 v=p-GL;float a=atan(v.y,v.x),d=mod(-2.415-a,6.28319);return V[0].z-min(d,6.28319-d)*GR;}
// chin and neck flow out of the disc like a drop: below, what she becomes ends on a round that slowly moves away from the disc
float shape(vec2 p,vec2 q){float b=inside(q);if(V[0].w<.5)return b;float r=length(p-GL-vec2(0.,V[0].y)),o=V[0].x-r,h;
if(p.y>1060.){const vec2 D=vec2(-38.,66.);vec2 w=p-vec2(440.,1140.);float t=clamp(dot(w,D)/dot(D,D),0.,1.),c=mix(12.5,.3,t*(.35+.65*t))-length(w-D*t);h=max(8.-abs(b-c),0.)/8.;b=max(b,c)+h*h*2.;} // its end runs out into the first threads
float g=285.*smoothstep(560.,1650.,V[0].z),k=mix(14.,clamp(43.-.165*g,8.,40.),smoothstep(620.,900.,V[0].z)),m=V[0].x+g-r+500.*smoothstep(860.,740.,p.y);h=max(k-abs(b-m),0.)/k;b=min(b,m)-h*h*k*.25;
float a=ahead(p),low=smoothstep(600.,980.,p.y);a=mix(a,max(a,V[0].z-650.-.3*max(V[0].z-a-650.,0.)),low);return mix(max(o,-110.),b,smoothstep(0.,mix(300.,500.,low),a));}\n`;
  const MOUTH = `float parting(float x){return 850.+textureLod(PART,vec2((clamp(x,268.,422.)-268.+.5)/${PX}.,.5),0.).r;}
float gap(float x){float t=clamp((x-280.5)/128.,0.,1.);return min(1.,3.6*pow(t,.80)*pow(1.-t,1.12));}
const float UP=.30;
vec2 lips(vec2 p){if(U[3].x+U[3].z+abs(U[3].y-1.)<.002||p.x<150.||p.x>640.||p.y<760.||p.y>1110.)return p;float y=p.y-parting(p.x),x=p.x-297.5,O=U[3].x;
float B=exp(-pow((p.x-319.5)/118.,2.)),down=y>=0.?(1.-UP)*O*mix(gap(p.x),.80*B,smoothstep(0.,40.,y))*(1.-smoothstep(975.,1085.,p.y)*smoothstep(-6.,30.,y)):-UP*O*gap(p.x)*exp(y/13.)*smoothstep(-52.,-18.,y);
p.x+=x*(U[3].y-1.)*exp(-y*y/760.)*(x<0.?1.-smoothstep(16.,36.,-x):1.-smoothstep(115.,215.,x));p.y+=down;p.y-=y*.30*U[3].z*exp(-y*y/130.)*smoothstep(-26.,-10.,x)*(1.-smoothstep(98.,130.,x));return p;}\n`;
  const BODY = MOUTH + `float seg(vec2 p,vec2 a,vec2 b){vec2 d=b-a;p-=a;return length(p-d*clamp(dot(p,d)/dot(d,d),0.,1.));}
float away(vec2 p){return max(0.,min(length(p-GL)-GR,min(seg(p,vec2(720.,955.),vec2(470.,1130.)),seg(p,vec2(470.,1130.),vec2(200.,1300.)))));}
float depthAt(vec2 p){float d=textureLod(DEPTH,(p/6.)/vec2(${dep.w}.,${dep.h}.),0.).r;return 330.*max(0.,d-.22)*smoothstep(0.,58.,inside(p));}
vec2 turned(vec2 p,float z,float d){float f=smoothstep(1300.,1000.,p.y)/(1.+pow(d/520.,2.)),l=smoothstep(0.,330.,d);vec3 a=mix(U[1].xyz,U[2].xyz,l)*f;vec2 N=vec2(445.,1130.);p+=vec2(a.x*46.+sin(a.x)*z,-a.y*40.-sin(a.y)*z);p-=N;float c=cos(a.z),s=sin(a.z);p=N+vec2(p.x*c-p.y*s,p.x*s+p.y*c);p.y-=U[0].w*1.7*smoothstep(1420.,1050.,p.y);return p;}
vec2 sway(vec2 p,float d){float t=U[0].x,A=U[0].z*(1.4+.052*min(d,850.))*smoothstep(0.,70.,d);vec2 q=vec2((p.x-t*50.)/430.,p.y/270.);float a=gn(q),b=gn(q*2.13+vec2(-t*.10,7.3))*min(1.,170./max(d,1.)+.12),c=gn(vec2((p.x-t*66.)/680.,p.y/900.+3.7));return vec2(.30*b,1.)*A*(.80*a+.36*b+1.25*c);}
vec2 unfurl(vec2 p,float d,float w){if(w>=1.)return p;float h=smoothstep(1240.,960.,p.y),r=d,u=smoothstep(0.,1.,(w*3300.-r*.95)/1200.);u=mix(1.,u,h);vec2 v=p-GL;float R=length(v),th=(1.-u)*min(r,900.)/GR*.16,k=mix((GR+(R-GR)*.80)/max(R,1.),1.,u);float c=cos(th),s=sin(th);return GL+vec2(v.x*c-v.y*s,v.x*s+v.y*c)*k;}
vec2 outer(vec2 p){float d=away(p);vec2 q=unfurl(p,d,U[5].z);q+=sway(p,d);q=mix(q,p+(q-p)*.76,U[2].w);q.x-=U[2].w*d*.075*smoothstep(0.,160.,d);q.y-=U[2].w*190.*(1.-exp(-d/190.))*.07*smoothstep(0.,160.,d)*sign(q.y-GL.y)*smoothstep(0.,200.,abs(q.y-GL.y));return turned(q,0.,d);}
float hairPart(vec2 p){return mix(U[9].y,U[9].x,smoothstep(1160.,1020.,p.y));}\n`;
  const lit = `vec4 lit(vec3 e){return vec4(1.-exp(-e),0.);}\n`, HAIR = `uniform sampler2D HAIR,WT;const vec2 HS=vec2(${HW}.,${HH}.);uniform float fine,open;${Kit.GLSL.cubic}
vec3 takes(vec2 p,float lod){vec2 u=(p+.5)/HS;vec3 c=lod>=0.?textureLod(HAIR,u,lod).rgb:fine>.5?texCubic(HAIR,u,HS).rgb:texture(HAIR,u,-.35).rgb;vec3 A=max(-log(max(c,.015)/PAPER),-.047);if(open>0.){float f=1.-smoothstep(1392.,1290.,p.y)*smoothstep(4.,60.,p.y),l=abs(dot(A,vec3(.3,.59,.11)));A*=max(0.,l-f*1.9*open)/(l+1e-4)*(1.-f*f*f);}return A;}\n`;
  const programs = {}, P = (n, vs, fs) => programs[n] = Kit.program(gl, '#version 300 es\n' + vs, '#version 300 es\n' + fs, 'day ' + n);

  // ---------- threads ----------
  const RIB = `layout(location=0)in vec2 a;layout(location=2)in float way;layout(location=3)in vec2 own;layout(location=4)in vec2 before;layout(location=5)in vec2 after;layout(location=8)in float stem;layout(location=9)in float taper;
#define AT(q) (q*2730.625-200.)\n`, ENDS = `vec2 p=AT(a),p0=AT(before),p2=AT(after);float w=way*4095.94;vec2 rt=normalize(p2-p0+1e-5),rn=vec2(rt.y,-rt.x);`;
  // once, while loading: how many ribbons share a point of the drawing. Every one gets its part of it, and together they give exactly the drawing
  P('weigh', `precision highp float;${RIB}out float d,tp;void main(){${ENDS}d=(gl_VertexID&1)==1?${(SIG * 2.7).toFixed(2)}:-${(SIG * 2.7).toFixed(2)};tp=taper;vec2 q=(p+rn*d+.5)/vec2(${HW}.,${HH}.);gl_Position=vec4(q*2.-1.,0.,1.);}`, `precision highp float;in float d,tp;out vec4 o;void main(){o=vec4(tp*max(0.,exp(-d*d*${(.5 / SIG / SIG).toFixed(5)})-.0262));}`);
  P('strands', `${HER}${Kit.GLSL.place}${BODY}${RIB}out float d;out vec2 rp;out vec4 v;
vec2 here(vec2 p,float w){vec2 q=outer(p);float t=U[0].x,k=min(w,900.);q.y+=U[0].z*(.35+.0062*k)*n1(w/330.-t*.22+own.x*9.,own.y)*smoothstep(0.,40.,w);return q;}
void main(){${ENDS}vec2 q=here(p,w),q0=here(p0,w-7.),q2=here(p2,w+7.),t=normalize(q2-q0+1e-5),n=vec2(t.y,-t.x);
float F=U[5].z*2700.-w-160.*fract(own.x*7.3+stem*31.),g=mix(smoothstep(0.,760.,F),1.,smoothstep(.9,1.,U[5].z));
float late=abs(stem*${NM}.-${LIPS}.)*2./2900.+w/2300.,gl=U[0].z*(.30*n1(w/250.-U[0].y*.62+own.x*13.,own.y)+.12*n1(w/80.-U[0].y*.8+own.y*31.,own.x))+1.15*U[6].x*said(late)-.45*U[7].x*smoothstep(0.,300.,w)*(.6+.4*n1(w/400.-U[0].y*.2,own.x));
float lv=mix(.22,1.,hairPart(p))*(1.-.42*U[7].y*smoothstep(120.,900.,w));
v=vec4(g,taper,gl,lv);d=(gl_VertexID&1)==1?${(SIG * 2.7).toFixed(2)}:-${(SIG * 2.7).toFixed(2)};if(g<.004)d=0.;rp=p+rn*d;gl_Position=place(q+n*d);}`,
    `${HER}${HAIR}in float d;in vec2 rp;in vec4 v;out vec4 o;void main(){float w=v.y*max(0.,exp(-d*d*${(.5 / SIG / SIG).toFixed(5)})-.0262),s=w/(textureLod(WT,(rp+.5)/HS,0.).r+${WB});vec3 A=takes(rp,-1.),m=takes(rp,3.);A=m+(A-m)*(1.+.28*U[0].z*smoothstep(.85,1.,U[5].z)+v.z*smoothstep(.02,.4,m.g));
if(v.x<1.){float n=1.-smoothstep(.1,1.,v.x);s=mix(v.y*.42*smoothstep(.02,.08,m.g),s,1.-n)*exp(-d*d*n*n*.8/(1.+.5*V[1].z))*smoothstep(0.,.12,v.x);A=mix(vec3(.78,1.16,1.85),A,smoothstep(.1,.8,v.x));}
o=vec4(A*s*v.w,0.);}`);
  // what no ribbon reaches lies on a soft net and moves with it
  const VX = 112, VY = 62;
  P('net', `${HER}${Kit.GLSL.place}${BODY}out vec2 rp;out vec2 g;void main(){rp=vec2(gl_VertexID%${VX},gl_VertexID/${VX})*vec2(${((HW - 1) / (VX - 1)).toFixed(4)},${((HH - 1) / (VY - 1)).toFixed(4)});float d=away(rp),w=U[5].z;g=vec2(smoothstep(0.,1.,(w*2300.-d*1.0-750.)/500.),mix(.22,1.,hairPart(rp))*(1.-.42*U[7].y*smoothstep(120.,900.,d)));if(w>=1.)g.x=1.;gl_Position=place(outer(rp));}`,
    `${HER}${HAIR}in vec2 rp,g;out vec4 o;void main(){vec3 A=takes(rp,-1.);o=vec4(A*${WB}/(textureLod(WT,(rp+.5)/HS,0.).r+${WB})*g.x*g.y,0.);}`);
  P('lash', `${HER}${Kit.GLSL.place}${BODY}out vec2 u;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1),p=vec2(160.,600.)+c*vec2(64.,68.),k=vec2(210.,640.);u=c;vec2 b=turned(k,0.,0.)-k;float s=U[10].x;gl_Position=place(p+b+vec2(1.,13.)*s);}`, `${HER}in vec2 u;uniform sampler2D S;uniform float g;out vec4 o;void main(){o=vec4(texture(S,u).rgb*g,0.);}`);
  const RAYV = `${HER}${Kit.GLSL.place}uniform vec2 at;uniform vec4 R[${rays.h}];uniform float g,turn,light;out vec2 q;flat out int k;out float s,len;void main(){k=gl_InstanceID;vec4 r=R[k];float a=r.x+turn,sh=n1(U[0].y*.62+float(k)*3.7,.31)*U[0].z;len=(1.+.13*sh+.30*(g-1.))*(.25+.75*min(g,1.));s=(1.+.22*sh)*min(g,1.25);if(abs(r.w-light)>.5)s=0.;vec2 c=vec2(gl_VertexID&1,(gl_VertexID>>1)*2-1);float w=4.4+.8*(V[1].z-1.)*step(1.,V[1].z);q=vec2(c.x*r.z*1.15*len,c.y*w);vec2 t=vec2(cos(a),sin(a));gl_Position=s<=0.?vec4(2.,2.,2.,1.):place(at+t*q.x+vec2(-t.y,t.x)*(q.y+r.y));}`;
  P('ray', RAYV, `${HER}${lit}uniform float light;in vec2 q;in float s,len;flat in int k;uniform sampler2D RAY;out vec4 o;void main(){float u=q.x/len,b=clamp(q.y,-4.4,4.4)*2.+9.;vec3 a=vec3(0.);float wd=max(1.,V[1].z*.8);for(int j=-1;j<2;j++)a+=texture(RAY,vec2((u+.5)/224.,(float(k)*19.+clamp(b+float(j)*wd*.9,0.,18.)+.5)/${rayB.h}.)).rgb*(j==0?.5:.25);a*=s;if(light>.5)a=max(a,0.);o=light>.5?lit(a):vec4(a,0.);}`);
  P('lay', Kit.FULL.split('\n').slice(1).join('\n'), `precision highp float;uniform sampler2D INK;uniform vec3 paper;uniform vec2 res;out vec4 o;${Kit.GLSL.ink}void main(){vec3 A=textureLod(INK,gl_FragCoord.xy/res,0.).rgb;float l=abs(dot(A,vec3(.3,.59,.11)));if(l<.004)discard;A*=smoothstep(.004,.018,l);A=mix(A,2.6+(A-2.6)*.35,step(2.6,A));o=ink(exp(-A),paper);}`);

  // ---------- the body ----------
  const MW = 101, MH = 127, BX = [172, 290, 704, 914];
  P('face', `${HER}${Kit.GLSL.place}${BODY}out vec2 p;void main(){int i=gl_VertexID>>1;p=vec2(120.+float(i)*8.,240.+float((gl_VertexID&1)+gl_InstanceID)*8.);gl_Position=place(turned(p,depthAt(p),0.));}`,
    `${HER}${lit}${MOUTH}${Kit.GLSL.cubic}${Kit.GLSL.noise.split('\n').slice(0, 1).join('\n')}
${Kit.GLSL.ink}uniform vec3 paper;float sg(float x){return 1./(1.+exp(-clamp(x,-30.,30.)));}
in vec2 p;uniform sampler2D FACE,STRONG,CLOSED,SMALL,LIDS,SIDE;uniform float px,fine;out vec4 o;
vec3 E(vec3 c){return -log(1.-min(c,.9965));}vec3 Q(vec3 c){return pow(c,vec3(1.66667));}
const vec2 O=vec2(${BX[0]}.,${BX[1]}.),Z=vec2(${BX[2]}.,${BX[3]}.);
float M=0.;
vec3 skin(vec2 q){vec2 u=(q-O+.5)/Z;vec3 a;if(fine>.5){vec3 c=max(texCubic(FACE,u,Z).rgb,0.);a=E(Q(clamp(c+(c-textureLod(FACE,u,1.).rgb)*.4,0.,1.)));}else a=E(Q(texture(FACE,u).rgb));return M>.004?mix(a,E(Q(texture(STRONG,u).rgb)),M):a;}
vec3 shut(vec2 q,int k){vec2 s=vec2(192.,200.),c=k==0?clamp(q-vec2(355.,556.),vec2(1.),vec2(188.,114.)):clamp(q-vec2(182.,592.),vec2(1.),vec2(110.,82.))+vec2(0.,116.);return E(Q(texture(CLOSED,(c+.5)/s).rgb))*(1.+.9*M);}
vec3 iris(vec2 q,int k){vec2 s=vec2(200.,64.),c=k==0?clamp(q-vec2(427.,576.),vec2(0.),vec2(52.)):clamp(q-vec2(228.,614.),vec2(0.),vec2(44.))+vec2(56.,0.);return E(max(texCubic(SMALL,(c+.5)/s,s).rgb,0.));}
void eye(vec2 q,int k,vec4 box,float s,inout vec3 e){if(q.x<box.x||q.x>box.y||q.y<box.z||q.y>box.w)return;float n=k==0?${NX}.:${FX}.,x=clamp(q.x-(k==0?370.:203.),0.,n-1.);vec3 t=textureLod(LIDS,vec2((x+.5)/${NX}.,k==0?.25:.75),0.).rgb+600.;
float border=smoothstep(box.x,box.x+14.,q.x-(k==0?0.:22.))*smoothstep(box.y,box.y-14.,q.x)*smoothstep(box.z,box.z+12.,q.y)*smoothstep(box.w,box.w-12.,q.y);
float tail=k==0?smoothstep(486.,520.,q.x):0.,L=clamp(s+(1.-s)*(.16*max(0.,-U[10].w)-.05*max(0.,U[10].w)),0.,1.),y=mix(t.x,t.z,L),d=q.y-y,H=k==0?46.:34.,up=smoothstep(-H,-3.,d);
float w=smoothstep(.12,.92,s);
vec3 lid=skin(q-vec2(0.,(y-t.x)*up));if(w>0.)lid=mix(lid,shut(q-vec2(0.,(y-t.z)*up),k),w*border);
vec3 b=skin(q-vec2(0.,(y-t.x)*tail*(1.-smoothstep(4.,18.,d))));float open=(1.-tail)*smoothstep(.6,2.2,q.y-t.x)*smoothstep(.6,2.2,t.y-q.y);
if(open>0.&&s<1.){vec2 g=k==0?vec2(U[10].z*11.5,-U[10].w*6.):vec2(U[10].z*8.5,-U[10].w*5.);vec3 i=iris(q-g,k);float sh=smoothstep(0.,9.,d);b+=i*open*(1.+.35*U[6].x*U[3].w)*(.12+.88*U[8].y)*mix(1.,.45+.55*sh,min(1.,s*4.));}
if(s>.6)b=mix(b,shut(vec2(q.x,max(q.y,t.z+4.5)),k),max(smoothstep(.62,.95,s),.0)*border);b=mix(lid,b,smoothstep(1.6,2.6,d));
e=mix(e,b,step(.001,border)*smoothstep(0.,.25,border));}
void main(){vec2 q=p;float hole=0.,v=0.,G=0.,edge=0.;
if(p.x>200.&&p.x<560.&&p.y>780.&&p.y<1090.&&U[3].x+U[3].z+abs(U[3].y-1.)>.002){float x=297.5+(p.x-297.5)/U[3].y,y0=parting(x);G=U[3].x*gap(x);float a=y0-UP*G,b=y0+(1.-UP)*G,s=p.y>y0?1.:-1.;
for(int k=0;k<5;k++){vec2 t=q;t.y=s>0.?max(t.y,parting(t.x)+.01):min(t.y,parting(t.x)-.01);q=t-(lips(t)-p);}q.y=s>0.?max(q.y,parting(q.x)+.01):min(q.y,parting(q.x)-.01);
float W=.7+.4*px;hole=smoothstep(-W,W,p.y-a)*smoothstep(-W,W,b-p.y)*smoothstep(.3,2.2,G);v=clamp((p.y-a)/max(b-a,.5),0.,1.);edge=smoothstep(1.,5.,G)*exp(-pow((p.y-b-1.1)/(1.1+.4*px),2.));}
float S=shape(p,q),fw=max(length(vec2(dFdx(S),dFdy(S))),1e-3);float ring=(1.-smoothstep(.22,.92,U[5].z))*(V[0].w>.5?smoothstep(0.,40.,V[0].z):1.);if(S<(ring>.001?-10.-2.5*px:-1.5*fw))discard;q.y+=U[11].w*(6.*bump(q,vec2(438.,528.),vec2(120.,34.))+5.*bump(q,vec2(226.,572.),vec2(50.,26.)));vec2 u=(q/6.)/vec2(${dep.w}.,${dep.h}.);const vec2 f=vec2(1./${dep.w}.,1./${dep.h}.);vec2 N=vec2(textureLod(DEPTH,u-vec2(f.x,0.),0.).r-textureLod(DEPTH,u+vec2(f.x,0.),0.).r,textureLod(DEPTH,u-vec2(0.,f.y),0.).r-textureLod(DEPTH,u+vec2(0.,f.y),0.).r)*12.;N/=sqrt(1.+dot(N,N));
float r=length(q-vec2(315.5,862.)),far=length(q-vec2(256.,411.));
float V_=U[6].x*said(r/1500.)*(exp(-r*r/62000.)*1.05+.16),wake=smoothstep(0.,1.,(U[5].y*1.55-far/900.)/.5);
float parts=1.;if(U[8].x+U[8].y+U[8].z+U[8].w<3.999){float a=smoothstep(560.,470.,q.y),b=bump(q,vec2(241.,640.),vec2(80.,52.))+bump(q,vec2(450.,612.),vec2(110.,60.)),c=bump(q,vec2(328.,880.),vec2(130.,110.))+.01,d=smoothstep(960.,1060.,q.y);parts=mix(.27,1.,(a*U[8].x+b*U[8].y+c*U[8].z+d*U[8].w)/(a+b+c+d));}
float sun=dot(N,U[4].xy)*.055,L=(U[4].z+sun*(1.-.5*U[7].x)+U[0].w*.05);
L*=1.-U[7].x*(.38+.22*gn(q/260.+vec2(U[0].y*.16,-U[0].y*.11)));M=clamp((L-1.)*.9+V_*.62+U[6].z*U[6].x*.05,0.,.85)*wake;L=min(L,1.);
vec3 e=skin(q);if(px>1.15&&q.y>555.&&q.y<680.&&q.x<550.){vec3 A=vec3(0.),e1;for(int j=0;j<5;j++){vec2 t=q+vec2(j%2==0?-.2:.2,(float(j)-2.)*.25)*px;e1=e;eye(t,0,vec4(360.,544.,560.,668.),U[10].y,e1);eye(t,1,vec4(${BX[0]}.,292.,596.,674.),U[10].x,e1);A+=(1.-exp(-e1))*(j==2?.28:j==1||j==3?.23:.13);}e=E(A);}
else{eye(q,0,vec4(360.,544.,560.,668.),U[10].y,e);eye(q,1,vec4(${BX[0]}.,292.,596.,674.),U[10].x,e);}
e=max(e-BASE,0.);if(hole>0.){vec3 deep=GOLD*(.010+(.10+.15*U[3].w)*v*v*v);e=mix(e,deep,hole);}e+=GOLD*edge*(.10+.30*U[3].w)*smoothstep(407.,327.,q.x)*(1.-hole);
if(U[6].w>.01)e+=GOLD*U[6].w*1.5*(bump(q,vec2(450.,611.),vec2(48.,13.))*(1.-U[10].y)+.7*bump(q,vec2(243.,643.),vec2(32.,13.))*(1.-U[10].x));
e*=L*wake*wake*parts;
float R=textureLod(SIDE,u,0.).r,k=U[7].y*(.34+.62*V[1].x);e+=R*sqrt(R)*1.25*k*vec3(1.25,.56,.58)*(.35+.65*wake);
vec2 gb=(p-GL-vec2(0.,V[0].y))/V[0].x;float dome=sqrt(max(0.,1.-dot(gb,gb))),sheen=max(0.,dot(vec3(gb,dome),vec3(-.52,-.58,.63)));e+=GOLD*(.035*sheen+.050*pow(sheen,5.))*(1.-wake)*(1.+.25*V[1].w); // asleep: a globe and not a hole
e=e+BASE*(1.-.35*hole);
e*=1.+(hash(floor(gl_FragCoord.xy))-.5)*.13*smoothstep(1.6,.6,px); // velvet: a grain at the size of the screen
float zz=smoothstep(.45,.9,U[5].z),neck_=smoothstep(mix(1240.,1178.,zz),mix(1215.,1120.,zz),p.y),cover=clamp(S/min(fw,3.)+.5,0.,1.)*neck_;o=vec4((lit(e).rgb+(hash(floor(gl_FragCoord.yx)+7.)-.5)*.006)*cover,cover);
if(ring>.001){ // while she wakes the gold is drawn from the shape itself, so it stays closed wherever the shape goes
ring*=neck_;float d=-S*px/clamp(fw,.8*px,1.5*px),F=V[0].w>.5?ahead(p):2000.,t=smoothstep(0.,420.,F),h=mix(.72+.10*px,1.35,t),s=.34+.26*px*px/(1.+px)+.24*t,y=max(-d,0.),in_=sg(-d/s),line=min(1.,ring*sg((d+h)/s)*sg((h-d)/s)*(1.+exp(-2.*h/s)));
float W=t+.8*smoothstep(0.,200.,F)*exp(-pow((F-200.)/150.,2.));vec3 c=1.-exp(-vec3(1.38,1.03,.58)*(1.+1.2*exp(-pow((F-150.)/150.,2.)))),l=GOLD*ring*(max(0.,W*U[4].z-1.)*.55+W*(1.-smoothstep(.55,.95,U[5].y))*.30)*in_*(.7*exp(-y/3.)+.40*exp(-y/11.));l=1.-exp(-l*smoothstep(46.,30.,y));
float ow=.45+.35*px,od=d-h-.8-.3*px;vec4 T=ink(exp(-.30*ring*(1.+1.6*smoothstep(1.,4.,px))*exp(-od*od/(2.*ow*ow))*vec3(.44,.72,1.10)),paper);
T=T*(1.-in_)+vec4(l,max(l.r,l.g))*in_;T=T*(1.-line)+vec4(c,1.)*line;o=T+o*(1.-T.a);}}`);
  P('dust', `${HER}${Kit.GLSL.place}${BODY}layout(location=0)in vec4 a;layout(location=1)in float b;out vec3 c;out float s;void main(){vec2 p=a.xy,q=lips(p);float far=length(p-vec2(256.,411.)),w=smoothstep(0.,1.,(U[5].y*1.55-far/900.)/.5),r=fract(a.x*7.31+a.y*3.17),r2=fract(a.x*1.73+a.y*9.1);
float glint=1.+U[0].z*(.75*n1(U[0].y*.55*(.6+.8*r)+r2*50.,r)+.9*(U[4].x*cos(r*6.283)+U[4].y*sin(r*6.283))*.12);float l=length(p-vec2(315.5,862.));glint+=U[6].x*said(l/1500.)*(1.6*r2)*exp(-l*l/90000.);
float sg=sqrt(a.w*a.w*uTo.z*uTo.z+.10);s=.5/(sg*sg);float A=a.z*max(0.,glint)*a.w*a.w*uTo.z*uTo.z/(sg*sg)*w*w*min(U[4].z,1.4)*(1.-.4*U[7].x);A*=1.-min(1.,smoothstep(.05,.5,U[10].y)*smoothstep(0.,.3,bump(p,vec2(443.,600.),vec2(92.,44.)))+smoothstep(.05,.5,U[10].x)*smoothstep(0.,.3,bump(p,vec2(241.,632.),vec2(54.,40.))));A*=smoothstep(-.05,.1,inside(p))*mix(.27,1.,p.y<560.?U[8].x:U[8].y);c=A*vec3(1.22,1.,b);gl_PointSize=ceil(sg*6.);gl_Position=A<.004?vec4(2.,2.,2.,1.):place(turned(q,depthAt(p),0.));}`,
    `${HER}${lit}in vec3 c;in float s;out vec4 o;void main(){vec2 d=(gl_PointCoord-.5)*ceil(6.*sqrt(.5/s));o=lit(c*exp(-dot(d,d)*s));}`);
  // ---------- the white gold line. Asleep a hair of gold round the disc, awake her outline ----------
  P('rim', `${HER}${Kit.GLSL.place}${BODY}layout(location=0)in vec4 a;layout(location=1)in vec4 n;layout(location=2)in vec3 g;uniform float neck,ring;out float d;out vec4 C,H;
void main(){float s=n.z;vec2 p=a.xy,q=lips(p),nor=a.zw;
float grown=smoothstep(.22,.92,U[5].z);if(ring>.5){q=GL+n.xy*V[0].x+vec2(0.,V[0].y);nor=n.xy;}
q=turned(q,0.,0.);
float way=neck>.5?${S0}.*2.+(s-60.)*2.:abs(s-U[4].w)*2.,F=U[5].x-way,W=smoothstep(0.,150.,F)+.9*smoothstep(0.,40.,F)*exp(-pow((F-40.)/90.,2.))*(1.-smoothstep(.55,.95,U[5].z));
float sun=dot(nor,U[4].xy)*.075,late=neck>.5?(80.+s)*2./2900.+.05:abs(s-${LIPS}.)*2./2900.,V_=U[6].x*said(late),mouth_=neck>.5?0.:exp(-pow((s-${LIPS}.)/46.,2.));
float parts=mix(.27,1.,neck>.5?U[8].w:mix(mix(mix(U[8].z,U[8].y,smoothstep(${LIPS + 40}.,${LIPS + 130}.,s)),U[8].x,smoothstep(${S0 - 130}.,${S0 - 50}.,s)),U[9].x,smoothstep(${S0 + 200}.,${S0 + 420}.,s)));
float G=W*max(.12,U[4].z+sun)*(1.+.75*V_+.55*mouth_*V_+.25*U[6].z*U[6].x*mouth_)*parts;
float fade=neck>.5?mix(smoothstep(.05,.5,U[5].z),1.,smoothstep(190.,95.,s)):s<${JAW}.?mix(smoothstep(.2,.8,U[5].y),1.,smoothstep(${JAW - 6}.,${JAW + 4}.,s))*smoothstep(0.,${JAW}.,s):1.;fade*=smoothstep(1184.,1150.,a.y);
if(ring>.5){float f=smoothstep(80.,40.,V[0].z);C=vec4(f*(neck>.5?0.:1.),.52+.22*V[1].w,.72+.10*V[1].z,0.);H=vec4(.30*f,0.,0.,0.);}
else{fade*=grown;C=vec4(min(1.,G*1.3)*smoothstep(.55,.95,g.y)*fade,mix(2.5,5.,smoothstep(1120.,1020.,a.y))*min(G,1.5),g.x*pow(clamp(G,.05,4.),.32),0.);C.w=(max(0.,G-1.)*.55+W*(1.-smoothstep(.55,.95,U[5].y))*.30)*grown;H=vec4(g.z*1.7*smoothstep(0.,150.,F)*fade,U[7].y*(.16+.40*V[1].x)*smoothstep(-.15,.85,nor.x)*smoothstep(${S0 + 60}.,${S0 + 200}.,s+neck*-999.)*W*smoothstep(1140.,1060.,a.y)*grown,0.,0.);}
float r=max(6.+1.6*V[1].z,H.x>.004?8.+2.*V[1].z:0.);d=(gl_VertexID&1)==1?r:-max(6.+1.6*V[1].z,ring<.5&&(C.w>.004||H.y>.004)?46.:0.);if(max(C.x,max(H.x,H.y))<.003)d=0.;gl_Position=place(q+nor*d);}`,
    `${HER}${Kit.GLSL.ink}in float d;in vec4 C,H;uniform vec3 paper;uniform float ring;out vec4 o;float sg(float x){return 1./(1.+exp(-clamp(x,-30.,30.)));}void main(){float h=C.z,s=.34+.26*V[1].z*V[1].z/(1.+V[1].z)+(ring>.5?0.:.24*smoothstep(2.1,1.3,h)),line=C.x*sg((d+h)/s)*sg((h-d)/s)*(1.+exp(-2.*h/s)),y=max(-d,0.),in_=sg(-d/s);line=min(line,1.);
vec3 gold=vec3(1.38,1.03,.58),c=1.-exp(-(ring>.5?gold:mix(gold,vec3(1.16,.98,.80)*C.y,smoothstep(0.,2.6,C.y))));vec3 l=GOLD*C.w*in_*(.7*exp(-y/3.)+.40*exp(-y/11.))+vec3(1.25,.56,.58)*H.y*in_*exp(-y/20.);l=1.-exp(-l*smoothstep(46.,30.,y));
float ow=.45+.35*V[1].z,od=d-h-.8-.3*V[1].z,k=H.x*(1.+1.6*smoothstep(1.,4.,V[1].z))*exp(-od*od/(2.*ow*ow));vec4 t=ink(exp(-k*mix(vec3(.14,.55,1.10),vec3(.44,.72,1.10),max(ring,smoothstep(1.,3.,V[1].z)))),paper);
o=t*(1.-in_)+vec4(l,max(l.r,l.g))*in_;o=o*(1.-line)+vec4(c,1.)*line;}`);
  // ---------- the star, and the small one at the end of her lashes ----------
  P('glare', `${HER}${Kit.GLSL.place}uniform vec2 at,un;out vec2 q,p0;void main(){q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*100.;p0=at+q-un;gl_Position=place(at+q);}`, `${HER}${lit}in vec2 q,p0;uniform sampler2D G;uniform float g,core;out vec4 o;void main(){float r=length(q),z=mix(.35,1.,min(1.,g))*(1.+.25*max(0.,g-1.)),S=shape(p0,p0),i=clamp(S/max(length(vec2(dFdx(S),dFdy(S))),1e-3)+.5,0.,1.);vec3 e=texture(G,vec2((r/z/6.+.5)/16.,.5)).rgb*min(g,1.3)*smoothstep(92.,70.,r);vec3 c=1.-exp(-e);
float a=smoothstep(17.5,9.,r/z)*min(1.,g*1.4)*step(r/z,40.);c*=i;if(core<.5){o=vec4(c,0.);return;}vec4 k=vec4(.985,.99,.985,1.)*a;float hl=exp(-pow((r/z-18.)/4.5,2.))*(1.-i)*(1.-a)*min(g,1.);o=k+vec4(PAPER*(vec3(1.012,1.,.962)-1.)*hl,0.);}`);
  P('star', `${HER}${Kit.GLSL.place}${BODY}out vec2 u;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1),p=vec2(506.,558.)+c*64.;u=(vec2(104.,0.)+c*64.)/vec2(200.,64.);vec2 k=vec2(527.5,590.),b=turned(k,depthAt(k),0.)-k;gl_Position=place(p+b+vec2(.5,-1.5)*U[10].y);}`, `${HER}${lit}in vec2 u;uniform sampler2D S;uniform float g;out vec4 o;void main(){vec3 c=texture(S,u).rgb;o=lit(-log(1.-min(c,.996))*g);}`);
  // ---------- arcs and planets: bronze on the paper, pale gold where they pass over the dark threads ----------
  const ARC = ['top', 'left', 'low'].map(n => ({ g: F('arcg_' + n).d, t: F('arc_' + n) })), AN = 220, AW = 430, arcT = c => field(AW, 3, 4, (x, y, k) => ARC[y].t.d[x * 5 + (c ? 4 : k)]), tArc = arcT(0), tArcW = arcT(1);
  P('arc', `${HER}${Kit.GLSL.place}uniform vec4 G[3];uniform vec4 T;uniform vec2 E[3];out float d,wd;out vec3 e;uniform sampler2D ARC,ARCW;void main(){int k=gl_InstanceID;vec4 g=G[k];float u=float(gl_VertexID>>1)/${AN - 1}.,da=k==0?T.x:k==1?T.y:T.z,a=radians(mix(E[k].x,E[k].y,u))+da;vec2 uv=vec2((u*${AW - 1}.+.5)/${AW}.,(float(k)+.5)/3.);vec4 t=textureLod(ARC,uv,0.);wd=textureLod(ARCW,uv,0.).r;wd=wd*wd+U[9].w;float w=3.2*sqrt(wd);d=(gl_VertexID&1)==1?w:-w;e=t.yzw*T.w;gl_Position=place(g.xy+vec2(cos(a),sin(a))*(g.z+t.x*exp(-da*da)+d));}`,
    `${HER}${Kit.GLSL.ink}uniform sampler2D INK;uniform vec3 paper;uniform vec2 res;in float d,wd;in vec3 e;out vec4 o;void main(){float f=exp(-d*d*.5/wd)/sqrt(6.2832*wd),h=0.;for(int j=0;j<9;j++){vec2 t=vec2(cos(float(j)*2.4),sin(float(j)*2.4))*float(j)*3.2/V[1].z;h+=dot(textureLod(INK,(gl_FragCoord.xy+t)/res,0.).rgb,vec3(.3,.59,.11))/9.;}h=smoothstep(.12,.42,h);vec4 k=ink(exp(-e*f),paper);float a=min(1.,e.g*f*1.1);o=mix(k,vec4(.73,.61,.41,1.)*a,h);}`);
  P('planet', `${HER}${Kit.GLSL.place}uniform vec4 at[3];out vec2 q;out float g;void main(){vec4 a=at[gl_InstanceID];q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*(10.+3.*V[1].z);g=a.z;gl_Position=place(a.xy+q);}`, `${HER}${lit}in vec2 q;in float g;out vec4 o;void main(){float R=5.6*mix(.4,1.,g)+.5*V[1].z,r=length(q),a=clamp((R-r)/V[1].z+.5,0.,1.)*min(1.,g*2.);vec3 n=vec3(q/R,sqrt(max(0.,1.-r*r/R/R)));float l=max(0.,dot(n,vec3(-.55,-.60,.58)));vec3 e=BASE*2.2+GOLD*(.42*l+2.6*pow(l,14.));o=vec4(lit(e).rgb*a,a);}`);

  // ---------- buffers ----------
  const WD = warp.d, WW = warp.w / 2, WH = warp.h, shift = (x, y, c) => { const u = clamp((x - 8) / 17, 0, WW - 1.001), v = clamp((y - 8) / 17, 0, WH - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = (a, b) => WD[(b * WW + a) * 2 + c]; return (k(i, j) * (1 - f) + k(i + 1, j) * f) * (1 - g) + (k(i, j + 1) * (1 - f) + k(i + 1, j + 1) * f) * g; };
  const sraw = await Kit.bytes(data.strands, true), sd = new DataView(sraw.buffer, sraw.byteOffset), ns = sd.getUint32(0, true), np = sd.getUint32(4, true); let o = 8; const cnt = new Uint16Array(sraw.slice(o, o + ns * 2).buffer); o += ns * 2;
  const u16 = () => { const r = new Uint16Array(np); let v = 0; for (let i = 0; i < np; i++) { v = v + (sraw[o + i] | sraw[o + np + i] << 8) & 65535; r[i] = v; } o += np * 2; return r; }, u8 = () => { const r = new Uint8Array(np); let v = 0; for (let i = 0; i < np; i++) { v = v + sraw[o + i] & 255; r[i] = v; } o += np; return r; };
  const sx = u16(), sy = u16(), sw = u16(); u8(); u8(); const st = u8(), SZ = 12, sb = new ArrayBuffer((np + ns * 3) * 2 * SZ), s16 = new Uint16Array(sb), s8 = new Uint8Array(sb), R = random(5), idx = [], upto = new Uint32Array(ns + 1);
  { let k = 0, at = 0; const put = (x, y, w, r1, r2, st, tp) => { for (let c = 0; c < 2; c++, at++) { const b = at * SZ; s16[b / 2] = clamp(x, 0, 65535); s16[b / 2 + 1] = clamp(y, 0, 65535); s16[b / 2 + 2] = w; s8[b + 8] = r1; s8[b + 9] = r2; s8[b + 10] = st; s8[b + 11] = tp; } }; for (let l = 0; l < ns; l++) { const lock = Math.floor(st[k] / 255 * 34 + R() * 1.4), r1 = (lock * 67 + R() * 16) & 255, r2 = (lock * 151 + 40) & 255, m = cnt[l], xy = i => { const X = sx[i] / 24 - 200, Y = sy[i] / 24 - 200; return [Math.round((X + shift(X, Y, 0) + 200) * 24), Math.round((Y + shift(X, Y, 1) + 200) * 24)]; }, A = xy(k), wait = sw[k] > 1000 ? 350 * 16 : 0; for (let i = 0; i < m; i++) sw[k + i] = Math.min(65535, sw[k + i] + wait); const A3 = xy(k + Math.min(3, m - 1)), al = 168 / Math.max(1, Math.hypot(A3[0] - A[0], A3[1] - A[1])), ax_ = (A[0] - A3[0]) * al, ay_ = (A[1] - A3[1]) * al; put(A[0] + 2 * ax_, A[1] + 2 * ay_, sw[k], r1, r2, st[k], 0); /* they begin a little below her edge, so nothing shines through between edge and threads */ put(A[0] + ax_, A[1] + ay_, sw[k], r1, r2, st[k], 0); idx.push(at - 4, at - 3); const bend = i => { if (i < 1 || i > m - 2) return 0; const p = xy(k0 + i - 1), q = xy(k0 + i), r = xy(k0 + i + 1), ax = q[0] - p[0], ay = q[1] - p[1], bx = r[0] - q[0], by = r[1] - q[1]; return Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) / Math.max(1, Math.hypot(ax + bx, ay + by) / 48); }, k0 = k, arc = [.2, .5, .8].every(f => { const [x, y] = xy(k0 + (m * f | 0)); return ARC.some(a => Math.abs(Math.hypot(x / 24 - 200 - a.g[0], y / 24 - 200 - a.g[1]) - a.g[2]) < 9); }); /* the night has a few strands on the arcs: by day they carry nothing */ for (let i = 0; i < m; i++, k++) { const X = sx[k] / 24 - 200, Y = sy[k] / 24 - 200, x = Math.round((X + shift(X, Y, 0) + 200) * 24), y = Math.round((Y + shift(X, Y, 1) + 200) * 24), tp = arc ? 0 : 255 * smooth(0, 5, m - 1 - i) * (sw[k - i] < 384 ? smooth(-1, .5, i) : smooth(0, 5, i)) * smooth(.115, .06, Math.max(bend(i), bend(i - 1), bend(i + 1), bend(i - 2), bend(i + 2))); idx.push(at - 2, at - 1); put(x, y, sw[k], r1, r2, st[k], tp); } const Y1 = xy(k - 1), Y2 = xy(k - 2); put(2 * Y1[0] - Y2[0], 2 * Y1[1] - Y2[1], sw[k - 1], r1, r2, st[k - 1], 0); idx.push(0xffffffff); upto[l + 1] = idx.length; } }
  const bufs = [], keep = b => (bufs.push(b), b), vao = f => { const v = gl.createVertexArray(); gl.bindVertexArray(v); f(); gl.bindVertexArray(null); bufs.push(v); return v; }, attr = (i, n, t, nrm, z, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, nrm, z, off); }, elements = a => { const b = keep(gl.createBuffer()); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.STATIC_DRAW); };
  const bS = keep(Kit.buffer(gl, s8)), vS = vao(() => { gl.bindBuffer(gl.ARRAY_BUFFER, bS); const U = gl.UNSIGNED_SHORT, b = gl.UNSIGNED_BYTE, h = 2 * SZ; attr(0, 2, U, true, SZ, h); attr(2, 1, U, true, SZ, h + 4); attr(3, 2, b, true, SZ, h + 8); attr(8, 1, b, true, SZ, h + 10); attr(9, 1, b, true, SZ, h + 11); attr(4, 2, U, true, SZ, 0); attr(5, 2, U, true, SZ, 2 * h); elements(new Uint32Array(idx)); });
  const grid = new Uint16Array((VY - 1) * (VX * 2 + 1)); { let q = 0; for (let y = 0; y < VY - 1; y++) { for (let x = 0; x < VX; x++) { grid[q++] = y * VX + x; grid[q++] = (y + 1) * VX + x; } grid[q++] = 65535; } } const vA = vao(() => elements(grid)), empty = vao(() => { });
  const bD = keep(Kit.buffer(gl, dust.d)), vD = vao(() => { gl.bindBuffer(gl.ARRAY_BUFFER, bD); attr(0, 4, gl.FLOAT, false, 20, 0); attr(1, 1, gl.FLOAT, false, 20, 16); });
  // the outline, two corners per point. Asleep the same line lies on the disc: jaw and chin on its lower half, the throat on what is left
  const line = (T, isMain) => { const n = T.h, a = new Float32Array(n * 2 * 11), X = i => T.d[clamp(i, 0, n - 1) * 5] - (i || isMain ? 0 : 3), Y = i => T.d[clamp(i, 0, n - 1) * 5 + 1] - (i || isMain ? 0 : 6), ang = new Float32Array(n), sg = isMain ? 1 : -1;
    if (isMain) { const dia = Math.atan2(my(S0) - 641.34, mx(S0) - 516.95); let leave = S0; for (let i = S0; i < n; i++) if (my(i) < 900 || mx(i) > 760) leave = i; let p = dia; for (let i = S0; i <= leave; i++) { let q = Math.atan2(my(i) - 641.34, mx(i) - 516.95); while (q < p - 1) q += 2 * Math.PI; ang[i] = q; p = q; } const e = p, end = e + (n - 1 - leave) * 2 / 340.5; for (let i = leave + 1; i < n; i++) ang[i] = e + (i - leave) * 2 / 340.5; for (let i = 0; i < S0; i++) ang[i] = mix(end - 2 * Math.PI, dia, i / S0); }
    for (let i = 0; i < n; i++) { let tx = 0, ty = 0; for (let j = -4; j <= 4; j++) { const w = 5 - Math.abs(j), q = clamp(i + j, 1, n - 2); tx += w * (X(q + 1) - X(q - 1)); ty += w * (Y(q + 1) - Y(q - 1)); } const l = Math.hypot(tx, ty) || 1; for (let c = 0; c < 2; c++) a.set([X(i), Y(i), ty / l * sg, -tx / l * sg, Math.cos(ang[i]), Math.sin(ang[i]), i, 0, T.d[i * 5 + 2], T.d[i * 5 + 3], T.d[i * 5 + 4]], (i * 2 + c) * 11); }
    const b = keep(Kit.buffer(gl, a)); return { n: n * 2, v: vao(() => { gl.bindBuffer(gl.ARRAY_BUFFER, b); attr(0, 4, gl.FLOAT, false, 44, 0); attr(1, 4, gl.FLOAT, false, 44, 16); attr(2, 3, gl.FLOAT, false, 44, 32); }) }; }, rimM = line(main, true), rimN = line(neck, false);
  const tHist = Kit.texture(gl, { w: 64, h: 2, as: 'r32f' }), hist = new Float32Array(128); gl.bindTexture(gl.TEXTURE_2D, tHist.t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.getExtension('OES_texture_float_linear') ? gl.LINEAR : gl.NEAREST);
  const RV = new Float32Array(rays.d), AG = new Float32Array(12), AE = new Float32Array(6), V = new Float32Array(8); ARC.forEach((a, i) => { AG.set([a.g[0], a.g[1], a.g[2], 0], i * 4); AE.set([a.g[3], a.g[4]], i * 2); });

  // how the ribbons share the drawing: painted once
  await Kit.ready(gl);
  const WT = Kit.target(gl, HW, HH, { as: deep ? 'r16f' : 'rgba8' }); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST); gl.colorMask(true, true, true, true); gl.bindFramebuffer(gl.FRAMEBUFFER, WT.f); gl.viewport(0, 0, HW, HH); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(programs.weigh.p); gl.bindVertexArray(vS); gl.drawElements(gl.TRIANGLE_STRIP, upto[ns], gl.UNSIGNED_INT, 0); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.BLEND);

  // ---------- her state ----------
  const { Z, U, AT, live, clear } = life({ Kit, noise, S0, mx, my, AG, off: [C0[0] - mx(S0), C0[1] - my(S0)] }), D = { un: [0, 0], loud: 0, draw: 0 }, reset = () => { clear(); hist.fill(0); V.fill(0); V[0] = 272.4; V[3] = 1; V[6] = 1; D.un[0] = D.un[1] = D.loud = D.draw = 0; };
  reset();
  function step(s) {
    live(s); const w = s.wake, b = U[3]; D.draw += (U[11] - D.draw) * (1 - Math.exp(-s.dt * 1.0)); U[11] = D.draw; /* threads of metal on paper flicker when they move fast: they draw in slowly */
    // asleep the moon is a little smaller. It fills itself like a breath before the light breaks out
    const size = 340.5 * (mix(.80, 1, smooth(.02, .30, w)) + .006 * b * (1 - smooth(.2, .4, w))); V[0] = size; V[1] = -2 * b * (1 - U[23]); V[2] = U[20]; V[3] = w < .90 ? 1 : 0; V[7] = b; D.loud += (s.hear.loud - D.loud) * (1 - Math.exp(-s.dt * 2.6)); V[4] = D.loud; /* the person's voice, without its trembling */
    const a = -2.415 + (Z.dia - S0) * 2 / 340.5, f = U[23], cx = 516.95 + size * Math.cos(a), cy = 641.34 + size * Math.sin(a) + V[1], i = Math.floor(Z.dia), g = Z.dia - i, px = mix(mx(i), mx(i + 1), g) + C0[0] - mx(S0), py = mix(my(i), my(i + 1), g) + C0[1] - my(S0), x0 = mix(cx, px, f), y0 = mix(cy, py, f);
    { const x = x0 + Z.yaw * 46 - 445, y = y0 - Z.pitch * 40 - 1130, c = Math.cos(Z.roll), q = Math.sin(Z.roll); Z.at[0] = 445 + x * c - y * q; Z.at[1] = 1130 + x * q + y * c - b * 1.7; } D.un[0] = Z.at[0] - x0; D.un[1] = Z.at[1] - y0;
    for (let k = 0; k < 64; k++) { hist[k] = s.voice.hist[k]; hist[64 + k] = s.hear.hist[k]; } gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tHist.t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 2, gl.RED, gl.FLOAT, hist);
  }
  const sheets = new Map(), sheet = (w, h) => { const k = w * 65536 + h; let t = sheets.get(k); if (!t) { if (sheets.size > 5) { const f = sheets.keys().next().value; Kit.drop(gl, sheets.get(f)); sheets.delete(f); } t = Kit.target(gl, w, h, { as: deep ? 'rgba16f' : 'rgba8', smooth: true }); sheets.set(k, t); } return t; };
  function draw(s, v) {
    const k = v.to[2], tiny = smooth(.24, .07, k), detail = Math.max(s.detail, k < .12 ? 2 : k < .3 ? 1 : 0), bg = s.col.bg; U[27] = tiny; const open_ = v.W > 1180 * k || v.to[1] > 3 || v.to[1] + 1402 * k < v.H - 3 ? 1 : 0; /* the page goes on above or below the drawing: there the threads end in points */ U[39] = Math.max(0, .10 * (1 / (k * k) - 1)); V[5] = tiny; V[6] = 1 / k;
    const use = n => { const p = programs[n], u = p.u; gl.useProgram(p.p); gl.uniform4fv(u.U, U); if (u.V) gl.uniform4fv(u.V, V); if (u.uRes) { gl.uniform2f(u.uRes, v.W, v.H); gl.uniform3f(u.uTo, v.to[0] + .5 * k, v.to[1] + .5 * k, k); } if (u.paper) gl.uniform3f(u.paper, bg[0], bg[1], bg[2]); if (u.HIST) Kit.bind(gl, u, 'HIST', 8, tHist); if (u.PART) Kit.bind(gl, u, 'PART', 9, tPart); if (u.DEPTH) Kit.bind(gl, u, 'DEPTH', 10, tDepth); if (u.SDF) Kit.bind(gl, u, 'SDF', 11, tSdf); if (u.HAIR) Kit.bind(gl, u, 'HAIR', 0, hair); if (u.WT) Kit.bind(gl, u, 'WT', 1, WT); if (u.open) gl.uniform1f(u.open, open_); if (u.fine) gl.uniform1f(u.fine, k > .85 && detail < 2 ? 1 : 0); return u; };
    let u; const over = () => gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA), light = () => gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE), turn = clamp((Z.dia - S0) * .002, -.05, .05);
    const rays_ = on => { u = use('ray'); gl.uniform2f(u.at, Z.at[0], Z.at[1]); gl.uniform4fv(u.R, RV); gl.uniform1f(u.g, Z.glare); gl.uniform1f(u.turn, turn); gl.uniform1f(u.light, on); Kit.bind(gl, u, 'RAY', 0, tRay); gl.bindVertexArray(empty); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rays.h); };
    // 1. what takes light from the paper, on its own sheet
    const inked = U[22] > 0 || Z.glare > .001, fine_ = k < .3 ? 1 : detail > 1 ? .5 : detail > 0 ? .75 : 1, iw = Math.max(1, Math.round(v.W * fine_)), ih = Math.max(1, Math.round(v.H * fine_)), T = sheet(iw, ih); gl.enable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.viewport(0, 0, iw, ih); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.blendFunc(gl.ONE, gl.ONE);
    if (U[22] > 0) { use('net'); gl.bindVertexArray(vA); gl.drawElements(gl.TRIANGLE_STRIP, grid.length, gl.UNSIGNED_SHORT, 0); use('strands'); gl.bindVertexArray(vS); gl.drawElements(gl.TRIANGLE_STRIP, upto[ns], gl.UNSIGNED_INT, 0); }
    if (Z.glare > .001) rays_(0); const lash_ = smooth(.45, .8, U[21]); if (lash_ > .01) { u = use('lash'); Kit.bind(gl, u, 'S', 0, tLash); gl.uniform1f(u.g, lash_); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, v.fb); gl.viewport(0, 0, v.W, v.H); over(); gl.bindVertexArray(empty);
    if (inked) { u = use('lay'); Kit.bind(gl, u, 'INK', 0, T); gl.uniform2f(u.res, v.W, v.H); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    if (Z.arcs > 0) { u = use('arc'); Kit.bind(gl, u, 'ARC', 0, tArc); Kit.bind(gl, u, 'ARCW', 1, tArcW); Kit.bind(gl, u, 'INK', 2, T); gl.uniform2f(u.res, v.W, v.H); gl.uniform4fv(u.G, AG); gl.uniform2fv(u.E, AE); gl.uniform4f(u.T, Z.turn[0], Z.turn[1], Z.turn[2], Z.arcs); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, AN * 2, 3); if (Z.planets > .01) { u = use('planet'); gl.uniform4fv(u.at, AT); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 3); } }
    // 2. the body, and the light in it
    u = use('face'); Kit.bind(gl, u, 'FACE', 0, face); Kit.bind(gl, u, 'STRONG', 1, strong); Kit.bind(gl, u, 'CLOSED', 2, closed); Kit.bind(gl, u, 'SMALL', 3, small); Kit.bind(gl, u, 'LIDS', 4, tLids); Kit.bind(gl, u, 'SIDE', 5, tSide); gl.uniform1f(u.px, 1 / k); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, MW * 2, MH);
    if (U[21] > 0 && k > .18 && detail < 2) { light(); use('dust'); gl.bindVertexArray(vD); gl.drawArrays(gl.POINTS, 0, dust.h); over(); }
    u = use('rim'); if (V[3] > .5 && V[2] < 80) { gl.uniform1f(u.neck, 0); gl.uniform1f(u.ring, 1); gl.bindVertexArray(rimM.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, rimM.n); } gl.uniform1f(u.ring, 0); if (U[22] > .22) { gl.uniform1f(u.neck, 1); gl.bindVertexArray(rimN.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, rimN.n); gl.uniform1f(u.neck, 0); gl.bindVertexArray(rimM.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, rimM.n); }
    gl.bindVertexArray(empty); if (Z.glare > .001) { u = use('glare'); gl.uniform2f(u.at, Z.at[0], Z.at[1]); gl.uniform2f(u.un, D.un[0], D.un[1]); Kit.bind(gl, u, 'G', 0, tGlow); gl.uniform1f(u.g, Z.glare); gl.uniform1f(u.core, 0); light(); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.uniform1f(u.core, 1); over(); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); light(); rays_(1); }
    const sp = smooth(.45, .8, U[21]) * mix(.2, 1, U[33]); if (sp > .01) { light(); u = use('star'); Kit.bind(gl, u, 'S', 0, small); gl.uniform1f(u.g, sp); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  }
  return {
    step, draw, reset,
    where(what) { return { mouth: [338, 858 + U[12] * .2], eyes: [348, 626], heart: [440, 1130], crown: [Z.at[0], Z.at[1]] }[what]; },
    free() { Kit.drop(gl, face, strong, closed, small, hair, tDepth, tSdf, tSide, tLash, tLids, tPart, tRay, tGlow, tArc, tArcW, tHist, WT, ...sheets.values()); sheets.clear(); for (const b of bufs) b instanceof WebGLBuffer ? gl.deleteBuffer(b) : gl.deleteVertexArray(b); for (const n in programs) gl.deleteProgram(programs[n].p); }
  };
}
})();
