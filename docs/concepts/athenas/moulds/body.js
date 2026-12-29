// What every mould shares: how she breathes, turns, blinks, looks and speaks. A mould only decides what she is made of.
// Her face lives in a sheet: a small picture of eyes, mouth and jaw that is drawn anew for every moment, from the chosen picture and, where something has to
// appear that it never showed (a closed lid, the inside of her mouth), from the second one. Points, threads and pieces take their colour from that sheet and
// their place from `pose`. Everything that depends on her picture comes in as a number or a texture; the text of the shaders is always the same.
(function () {
  'use strict';
  const M = window.MOULD = window.MOULD || {}, { min, max, abs, round, hypot, sqrt, exp, PI } = Math, NL = 64, ROWS = 5, CELL = 8;
  /** The size of her head: from her eyes to her chin, but never less than the breadth of her eyes asks for, because a bowed or lifted face is short and its head is not small. */
  const sizeOf = P => max(P.chin[1] - (P.eyes[0].iris[1] + P.eyes[1].iris[1]) / 2, (P.eyes[1].iris[0] - P.eyes[0].iris[0]) * 1.15);
  const { clamp, mix, smooth, blur } = M.tools;

  /** For every shader. L: her measure, from the line of her eyes to her chin */
  const LIB = Kit => `${Kit.GLSL.place}
uniform sampler2D uA,uB,uS,uR,uN;uniform vec2 uSize,uPiv,uHeart,uCrown,uFace;uniform vec4 uBox,uMo,uJaw,uBody,uSway,uTouch,uState;uniform vec2 uRest;uniform mat3 uHead,uLate;uniform vec3 uAcc,uYou,uLight;uniform float uL,uT,uWake,uV[33],uE[33],uPart[6],uAll;
float sq(float x){return x*x;}
float lum(vec3 c){return dot(c,vec3(.3,.59,.11));}
vec4 ln(float u,float row){return textureLod(uN,vec2((clamp(u,0.,1.)*${NL - 1}.+.5)/${NL}.,(row+.5)/${ROWS}.),0.);}
// the jaw. s: the closed line of her lips at this x. Below it everything sinks, the lips by the shape of the opening, the chin by how far it sank in her second picture
vec3 lips(float x){vec4 l=ln((x-uMo.x)/(uMo.y-uMo.x),2.);float in_=step(uMo.x,x)*step(x,uMo.y);return vec3(uMo.z+l.x,l.y*in_,l.z*in_);}
float low(vec2 p,vec3 l){float W=uMo.y-uMo.x,c=abs(p.x*2.-uMo.x-uMo.y)/W,d=max(p.y-l.x,0.),F=ln(d/(uMo.w-l.x),4.).x*(1.-smoothstep(.6,2.1,c));return uJaw.x*mix(F,l.y,exp(-d/(W*.2)));}
float up(vec2 p,vec3 l){return -uJaw.x*l.z*exp((p.y-l.x)/((uMo.y-uMo.x)*.2));}
vec2 shape(vec2 p,float s){float W=uMo.y-uMo.x,cx=(uMo.x+uMo.y)*.5,v=(p.y-s)/W,c=abs(p.x-cx)*2./W,w=exp(-9.*v*v)*(1.-smoothstep(.85,1.7,c));return vec2((p.x-cx)*(.09*uJaw.y-.2*uJaw.z)*w,-(p.y-s)*.24*uJaw.w*exp(-30.*v*v)*(1.-smoothstep(.85,1.3,c)));}
vec2 jaw(vec2 p){vec3 l=lips(p.x);vec2 d=shape(p,l.x);d.y+=p.y>=l.x?low(p,l):up(p,l);return d;}
vec4 relief(vec2 p){return textureLod(uR,p/uSize,0.);} // depth, how much it belongs to the head, how loose it hangs, how far from her heart (0..1)
vec4 living(vec2 q){vec2 b=(q-uBox.xy)/uBox.zw;if(b.x>.002&&b.y>.002&&b.x<.998&&b.y<.998)return textureLod(uS,b,0.);return textureLod(uA,q/uSize,0.);}
// from her resting place to where it is now. dz: in front of or behind its place; near: how much larger it looks for being nearer
vec2 pose(vec2 p,vec4 R,float dz,out float near){
 float f=length(p-uFace)/uL,sd=sign(p.x-uFace.x)*min(1.,abs(p.x-uFace.x)/(.4*uL)),z=R.x*uL;vec2 h=p/uL;
 p+=uBody.w*R.z*uL*.017*vec2(sin(f*4.6-uSway.x*1.7+sd+1.2*sin(h.y*2.+uSway.y)),.75*sin(f*4.-uSway.z*1.5+2.-sd*1.6+1.2*sin(h.x*1.9+uSway.w)));
 p+=uBody.w*(1.-R.y)*uL*.004*vec2(sin(h.y*3.2+uSway.x),.7*sin(h.x*2.8+uSway.z));
 if(uTouch.z>0.){vec2 t=uTouch.xy-p;p+=t*.12*R.z*uTouch.z*exp(-dot(t,t)/sq(.3*uL));}
 float D=7.*uL;vec3 a=vec3(p-uPiv,z+dz),b=mix(uHead*a,uLate*a,R.z);near=mix(1.,(D-z)/(D-b.z),R.y)*(1.+(1.-R.y)*dz/D);vec2 o=mix(p+(p-uPiv)*dz/D,uPiv+b.xy*near,R.y);
 float g=(p.y-uHeart.y)/(.6*uL);o.y-=uL*(uBody.x*.0085*exp(-g*g)*(1.-R.y)+uBody.y*.004*R.y);o.x+=(p.x-uPiv.x)*.0028*uBody.x*(1.-R.y);
 float s=1.+uBody.z*(.018+.03*max(R.x,0.)*R.y);near*=s;return uHeart+(o-uHeart)*s;}
// how much closer together the places around p lie now than in her picture: lights that are added up would burn there without it
float squeeze(vec2 p){float n;vec2 o=pose(p,relief(p),0.,n),x=(pose(p+vec2(12.,0.),relief(p+vec2(12.,0.)),0.,n)-o)/12.,y=(pose(p+vec2(0.,12.),relief(p+vec2(0.,12.)),0.,n)-o)/12.;return clamp(abs(x.x*y.y-x.y*y.x),.12,1.25);}
float tab(float d,bool ear){float f=clamp(d,0.,1.)*31.99;int i=int(f);return ear?mix(uE[i],uE[i+1],fract(f)):mix(uV[i],uV[i+1],fract(f));}
// how far a place is from where her voice comes from: 0 between heart and mouth, 1 at her outermost
float way(vec2 q){vec2 m=vec2((uMo.x+uMo.y)*.5,uMo.z),d=m-uHeart;float t=clamp(dot(q-uHeart,d)/dot(d,d),0.,1.);return length(q-uHeart-d*t)/(1.7*uL);}
float partAt(vec2 q){if(uAll>.5)return 1.;vec2 h=(q-uFace)/uL;float a=exp(-dot(h-vec2(0.,-1.1),h-vec2(0.,-1.1))/.35),b=exp(-dot(h*vec2(.6,1.)-vec2(0.,-.42),h*vec2(.6,1.)-vec2(0.,-.42))/.05),c=exp(-dot(h-vec2(0.,.35),h-vec2(0.,.35))/.09),d=exp(-dot(q-uHeart,q-uHeart)/sq(.45*uL)),e=smoothstep(.55,1.,abs(h.x))*smoothstep(1.,.3,h.y),g=smoothstep(.9,1.5,h.y);return mix(.24,1.,(a*uPart[0]+b*uPart[1]+c*uPart[2]+d*uPart[3]+e*uPart[4]+g*uPart[5]+1e-3)/(a+b+c+d+e+g+1e-3));}
// light on her: her own voice, the person's, her thoughts, the hour. c: premultiplied, a: how solid she is here
vec3 lit(vec3 c,float a,vec2 q,vec4 R){float w=way(q),V=tab(w,false),E=tab(length(q-uHeart)/(1.9*uL),true),l=lum(c);
 // her voice may lift no place by more than .07 of full light (linear), however bright the picture is there: a flash begins at .1, and words come four or five times a second
 vec3 d=c*.42*V+uAcc*a*(.04+.5*l)*.34*V;c+=d*min(1.,.07/(2.2*pow(max(l,.04),1.2)*max(lum(d),1e-4)));c=mix(c,c*.72+uYou*(.55*l+.05*a),clamp(E*.95,0.,.8));c*=1.-uState.y*.30*(1.-R.y)+uState.y*.10*R.y;c*=partAt(q);
 return c*mix(vec3(1.),vec3(1.05,.97,.87),uLight.y);}
float rise(float w,vec2 r){return smoothstep(0.,1.,(uWake-r.x-w*r.y)/.2);}
`;
  const SHEET = `uniform vec4 uEye[2],uIris[2];uniform vec3 uLid;uniform vec4 uGaze;uniform float uOther;in vec2 q;out vec4 o;
vec4 A(vec2 p){return textureLod(uA,p/uSize,0.);}
vec4 B(vec2 p){return textureLod(uB,p/uSize,0.);}
void main(){
 vec2 p=q;vec3 l=lips(q.x);for(int i=0;i<3;i++){p.x=q.x-shape(vec2(p.x,q.y),l.x).x;l=lips(p.x);}
 float y0=l.x+up(vec2(p.x,l.x),l),y1=l.x+uJaw.x*l.y;vec4 c;
 if(q.y>=(y0+y1)*.5){p.y=q.y;for(int i=0;i<7;i++){vec2 s=vec2(p.x,max(p.y,l.x));p.y=q.y-low(s,l)-shape(s,l.x).y;}p.y=max(p.y,l.x);}else{p.y=q.y;for(int i=0;i<4;i++){vec2 s=vec2(p.x,min(p.y,l.x));p.y=q.y-up(s,l)-shape(s,l.x).y;}p.y=min(p.y,l.x);}
 c=A(p);
 float gap=y1-y0,in_=clamp(q.y-y0+.5,0.,1.)*clamp(y1-q.y+.5,0.,1.)*smoothstep(.4,2.2,gap);
 if(in_>0.){float v=clamp((q.y-y0)/gap,0.,1.);vec4 t=ln((p.x-uMo.x)/(uMo.y-uMo.x),3.);vec4 b=B(vec2(p.x,uMo.z+mix(t.x,t.y,.08+.8*v)));vec3 deep=c.a*mix(vec3(.030,.016,.018),vec3(.09,.035,.035),smoothstep(.45,1.,v));if(uOther>.5)deep=mix(deep,b.rgb/max(b.a,.01)*c.a,smoothstep(.3,.8,b.a));c.rgb=mix(c.rgb,deep*(.55+.45*smoothstep(0.,.35,v)),in_);}
 for(int k=0;k<2;k++){vec4 E=uEye[k],I=uIris[k];float W=E.y-E.x,u=(q.x-E.x)/W;if(u<-.35||u>1.35)continue;vec3 t=ln(u,float(k)).xyz+E.z;float H=t.z-t.x;if(q.y<t.x-H||q.y>t.z+H)continue;
  float cl=k==0?uLid.x:uLid.y,sx=smoothstep(-.06,.05,u)*smoothstep(1.06,.95,u),e=mix(t.y,t.z,cl);
  // her gaze: the iris moves inside the opening, the lids stay
  float open=smoothstep(t.y-1.,t.y+.12*H,q.y)*(1.-smoothstep(t.z-.14*H,t.z+.02*H,q.y))*sx,r=length(q-I.xy)/I.z;vec2 g=uGaze.xy*I.z*open*(1.-smoothstep(1.,2.1,r));vec4 a=A(q-g);a.rgb*=1.+uGaze.z*open*(1.-smoothstep(.5,1.15,r));
  c=mix(c,a,step(.001,open));
  if(cl>.002){float s=t.x+(q.y-t.x)*(t.z-t.x)/max(e-t.x,1.),on=smoothstep(0.,.14,cl);vec4 b;
   if(uOther>.5){if(q.y<=e)b=B(vec2(q.x,q.y<t.x?q.y:s));else{b=B(q+vec2(0.,t.z-e))*smoothstep(.22*H,0.,q.y-e)*mix(.6,1.,cl);vec4 w=B(q);b=mix(b,w,smoothstep(.7,1.,cl));}c.rgb=c.rgb*(1.-b.a*on)+b.rgb*c.a*on;}
   else{float top=t.x-.5*H,sy=q.y<=e?top+(q.y-top)*(t.y-2.-top)/max(e-top,1.):q.y;if(q.y>top&&q.y<=e+2.){b=A(vec2(q.x,sy));b.rgb*=mix(.22,1.,smoothstep(0.,.10*H,e-q.y));c.rgb=mix(c.rgb,b.rgb,on*sx*smoothstep(e+1.5,e,q.y));}}
   c.rgb*=1.-.4*on*sx*(1.-cl)*step(e,q.y)*exp(-(q.y-e)/(.10*H));}
 }
 o=c;}`;

  /** A smooth line through nine heights, at u from 0 to 1. */
  function through(v, u) { const f = clamp(u) * 8, i = min(7, f | 0), t = f - i, a = v[max(0, i - 1)], b = v[i], c = v[i + 1], d = v[min(8, i + 2)]; return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); }

  /** What her picture knows of space, by rule: a head is a ball, what sticks out of it lies flatter, what hangs far from her face is loose. One value for every eighth point. */
  function relief(alpha, w, h, at) {
    const cw = Math.ceil(w / CELL), ch = Math.ceil(h / CELL), N = cw * ch, L = at.L, a = new Float32Array(N), out = new Float32Array(N * 4); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) a[y * cw + x] = alpha[min(h - 1, y * CELL + 4) * w + min(w - 1, x * CELL + 4)] / 255;
    // how deep inside her outline: distance to the ground, in two sweeps
    const d = Float32Array.from(a, v => v > .5 ? 1e4 : 0); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x; if (y) d[i] = min(d[i], d[i - cw] + 1); if (x) d[i] = min(d[i], d[i - 1] + 1); if (x && y) d[i] = min(d[i], d[i - cw - 1] + 1.41); if (y && x < cw - 1) d[i] = min(d[i], d[i - cw + 1] + 1.41); } for (let y = ch - 1; y >= 0; y--) for (let x = cw - 1; x >= 0; x--) { const i = y * cw + x; if (y < ch - 1) d[i] = min(d[i], d[i + cw] + 1); if (x < cw - 1) d[i] = min(d[i], d[i + 1] + 1); if (x < cw - 1 && y < ch - 1) d[i] = min(d[i], d[i + cw + 1] + 1.41); if (y < ch - 1 && x) d[i] = min(d[i], d[i + cw - 1] + 1.41); }
    const Z = new Float32Array(N), [fx, fy] = at.face, noseEnd = at.seam - .16 * L; for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x, X = x * CELL + 4, Y = y * CELL + 4, u = (X - fx) / (.7 * L), v = (Y - fy) / (1.05 * L), r = u * u + v * v, ball = r < 1 ? .6 * sqrt(1 - r) : 0, flat = .30 * (1 - exp(-min(d[i], 200) * CELL / (.4 * L))) - .22; Z[i] = max(ball - .02, flat) + .13 * exp(-(((X - mix(at.eyesX, at.mouthX, clamp((Y - at.line) / (at.seam - at.line))) - at.yaw * .14 * L * smooth(at.line, noseEnd, Y)) / (.13 * L)) ** 2)) * smooth(at.line - .05 * L, noseEnd, Y) * smooth(noseEnd + .1 * L, noseEnd, Y); }
    const s = blur(Z, cw, ch, L / CELL * .03, 2); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x, X = x * CELL + 4, Y = y * CELL + 4, side = smooth(.5, 1, abs(X - fx) / L), head = 1 - smooth(at.chin - (.1 + .25 * side) * L, at.chin + (.5 + .45 * side) * L, Y), far = hypot((X - fx) / .8, Y - fy) / L; out.set([s[i], head, smooth(1.05, 2.1, far) * mix(.25, 1, head), clamp(hypot(X - at.heart[0], Y - at.heart[1]) / at.reach)], i * 4); }
    return { cw, ch, data: out, at: (X, Y, k) => { const x = clamp(X / CELL - .5, 0, cw - 1.001), y = clamp(Y / CELL - .5, 0, ch - 1.001), i = x | 0, j = y | 0, u = x - i, v = y - j, o = (j * cw + i) * 4 + k, r = cw * 4; return (out[o] * (1 - u) + out[o + 4] * u) * (1 - v) + (out[o + r] * (1 - u) + out[o + r + 4] * u) * v; } };
  }
  /** Her own colour: the strongest one of her heart and her eyes, made bright. */
  function accent(P, at, eyes) { const spots = [[...at.heart, at.L * .05], ...eyes.map(e => e.iris)]; let best = [1, .8, .5], b = -1; for (const [x, y, r] of spots) { const s = [0, 0, 0]; let n = 0; for (let j = -r; j <= r; j += 2) for (let i = -r; i <= r; i += 2) { const X = round(x + i), Y = round(y + j); if (i * i + j * j > r * r || X < 0 || Y < 0 || X >= P.w || Y >= P.h) continue; const o = (Y * P.w + X) * 4; for (let k = 0; k < 3; k++) s[k] += P.data[o + k] / 255; n++; } const c = s.map(v => v / max(1, n)), hi = max(...c), sat = hi - min(...c); if (sat > b && hi > .1) { b = sat; best = c; } } const hi = max(...best); return best.map(v => mix(.22, 1, (v / hi) ** 1.15)); }

  /** The one colour of a being that is made of matter: every light in her picture counts by how much colour it has. */
  function matterColour(P) { const s = [0, 0, 0], d = P.data; for (let i = 0; i < d.length; i += 12) { const hi = max(d[i], d[i + 1], d[i + 2]); if (hi < 40) continue; const g = (hi - min(d[i], d[i + 1], d[i + 2])) / 255; for (let k = 0; k < 3; k++) s[k] += d[i + k] * g; } const hi = max(...s, 1e-6); return s.map(v => mix(.10, 1, v / hi)); }

  /** env: what the host gives to `make`. Returns the shared half of a being. bare: she is made of pieces only. Then her picture never reaches the graphics card, and there is no sheet and no skin. */
  M.body = async function (gl, env, pack, bare = false) {
    const { Kit, noise } = env, P = pack.places, S = {}, w = pack.w, h = pack.h, look = await M.open(pack.look.bytes, pack.look.type), other = pack.other ? await M.open(pack.other.bytes, pack.other.type) : null, [e0, e1] = P.eyes, mo = P.mouth;
    const line = (e0.iris[1] + e1.iris[1]) / 2, L = sizeOf(P), seam = mo.seam[4], eyesX = (e0.iris[0] + e1.iris[0]) / 2, mouthX = (mo.x[0] + mo.x[1]) / 2, made = pack.made || {}, [yaw0, pitch0] = M.POSE[made.pose] || [0, 0], at = { line, L, chin: P.chin[1], seam, eyesX, mouthX, yaw: yaw0, pitch: pitch0, /* a turned face lies to one side of the ball it sits on */ face: [(eyesX + mouthX) / 2 - yaw0 * .30 * L, line + (.22 - .24 * pitch0) * L], heart: P.heart, crown: P.crown, reach: hypot(P.heart[0] - P.crown[0], P.heart[1] - P.crown[1]) * 1.12, w, h };
    // where the picture ends she must not end like a photograph: sides and foot run out softly
    if (bare) { /* where her matter lies close together she is; the picture has no outline of its own */ const l = M.light(look), s = blur(l.map(v => v > .12 ? 1 : 0), w, h, L * .09, 2); for (let i = 0; i < s.length; i++) look.data[i * 4 + 3] = round(255 * smooth(.015, .09, s[i])); }
    const A = look.data, alpha = new Uint8Array(w * h), pre = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, wob = 7 * Math.sin(x * .021) + 5 * Math.sin(x * .053 + 1), a = A[i * 4 + 3] / 255 * smooth(h, h * .9, y + wob) * smooth(0, w * .045, min(x, w - 1 - x) + 3 * Math.sin(y * .03)); alpha[i] = round(a * 255); for (let k = 0; k < 3; k++) pre[i * 4 + k] = round(A[i * 4 + k] * a); pre[i * 4 + 3] = alpha[i]; }
    // how busy her picture is: the share of places (at half size) where the next point is more than a tenth of full light brighter or darker. A calm one has .1, a reef .5. The busier,
    // the more every nod of her makes the screen flicker, so a busy one nods slower, opens her mouth less and lets her voice push less (measured with flashes.mjs on three pictures)
    const lin = i => { const f = v => (v / 255) ** 2.2; return .2126 * f(pre[i]) + .7152 * f(pre[i + 1]) + .0722 * f(pre[i + 2]); }; let steps = 0, looked = 0; { const W = w >> 1, H = h >> 1, l = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * 2 * w + x * 2) * 4; l[y * W + x] = (lin(o) + lin(o + 4) + lin(o + w * 4) + lin(o + w * 4 + 4)) / 4; } for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { const i = y * W + x; if (alpha[(y * w + x) * 2] < 128) continue; looked++; if (max(abs(l[i + 1] - l[i]), abs(l[i + W] - l[i])) > .1) steps++; } }
    const busy = smooth(.17, .45, steps / max(1, looked));
    // what a slider may do. Up to where it stands at first it does what it says; above that it reaches only as far as she stays below three flashes a second, and on a busy picture hardly
    // further than at first. Measured with every slider at its end; it holds for a stranger's package, too, because it is not in the package
    for (const { key, start, top } of M.SLIDERS) { const end = mix(top, start + .02, busy); Object.defineProperty(S, key, { get: () => { const v = pack.settings ? pack.settings[key] : start; return v <= start ? v : start + (v - start) * (end - start) / (1 - start); } }); }
    const R = relief(alpha, w, h, at), acc = bare ? matterColour(look) : accent(look, at, P.eyes), T = {}; if (!bare) T.A = Kit.texture(gl, { w, h, data: pre, mips: true }); if (bare) ; else if (other) { const d = new Uint8Array(w * h * 4); for (let i = 0; i < d.length; i += 4) { const a = other.data[i + 3] / 255; d[i] = other.data[i] * a; d[i + 1] = other.data[i + 1] * a; d[i + 2] = other.data[i + 2] * a; d[i + 3] = other.data[i + 3]; } T.B = Kit.texture(gl, { w, h, data: d }); } else T.B = Kit.texture(gl, { w: 1, h: 1, data: new Uint8Array(4) });
    const half = Kit.half || toHalf; T.R = Kit.texture(gl, { w: R.cw, h: R.ch, as: 'rgba16f', data: half(R.data) });
    const N = new Float32Array(NL * ROWS * 4), put = (r, i, a) => N.set(a, (r * NL + i) * 4), ey = [e0, e1].map(e => (e.rim[4] + e.shut[4]) / 2); for (let i = 0; i < NL; i++) { const u = i / (NL - 1); [e0, e1].forEach((e, k) => { const c = through(e.crease, u), s = max(c + 4, through(e.shut, u)), r = clamp(through(e.rim, u), c + 1, s - 1); put(k, i, [c - ey[k], r - ey[k], s - ey[k], 0]); }); const x = mix(mo.x[0], mo.x[1], u), q = (x - mo.open[0]) / (mo.open[1] - mo.open[0]), in_ = q > 0 && q < 1, s = through(mo.seam, u), a = in_ ? through(mo.top, q) : s, b = in_ ? through(mo.bottom, q) : s, end = in_ ? sqrt(min(1, min(q, 1 - q) * 9)) : 0; put(2, i, [s - seam, max(0, b - s) * end, clamp(s - a, 0, .3 * mo.height) * end, 0]); put(3, i, [a - seam, b - seam, 0, 0]); put(4, i, [max(0, through(mo.fall, u)), 0, 0, 0]); }
    T.N = Kit.texture(gl, { w: NL, h: ROWS, as: 'rgba16f', data: half(N) });
    const bx0 = max(0, Math.floor(min(e0.x[0], mouthX - (mo.x[1] - mo.x[0]) * 1.15) - 8)), bx1 = min(w, Math.ceil(max(e1.x[1], mouthX + (mo.x[1] - mo.x[0]) * 1.15) + 8)), by0 = max(0, Math.floor(min(...e0.crease, ...e1.crease) - .12 * L)), by1 = min(h, Math.ceil(mo.end + mo.height + 6)), box = [bx0, by0, bx1 - bx0, by1 - by0]; if (!bare) T.S = Kit.target(gl, box[2], box[3], { as: 'rgba8', mips: true });
    const lib = LIB(Kit), HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n' + lib, sheet = bare ? null : Kit.program(gl, `${HEAD}out vec2 q;void main(){vec2 u=vec2((gl_VertexID<<1)&2,gl_VertexID&2);q=uBox.xy+u*uBox.zw;gl_Position=vec4(u*2.-1.,0.,1.);}`, HEAD + SHEET, 'sheet');
    const NX = 40, NY = 60, net = `in vec2 z_;out vec2 q;out vec4 R;void main(){q=vec2(float(gl_VertexID%${NX + 1}),float(gl_VertexID/${NX + 1}))/vec2(${NX}.,${NY}.)*uSize;R=relief(q);float n;gl_Position=place(pose(q,R,0.,n));}`.replace('in vec2 z_;', ''), ix = new Uint16Array(NX * NY * 6); for (let j = 0, q = 0; j < NY; j++) for (let i = 0; i < NX; i++, q += 6) { const a = j * (NX + 1) + i, b = a + NX + 1; ix.set([a, a + 1, b, b, a + 1, b + 1], q); }
    const skin = bare ? null : Kit.program(gl, HEAD + net, `${HEAD}uniform vec4 uSkin;uniform vec2 uRise;uniform vec3 uBg;uniform float uK;in vec2 q;in vec4 R;out vec4 o;
void main(){vec2 b=(q-uBox.xy)/uBox.zw;vec4 c=texture(uA,q/uSize);if(b.x>.002&&b.y>.002&&b.x<.998&&b.y<.998)c=textureLod(uS,b,max(0.,-log2(uK)-.3));float r=rise(R.w,uRise);vec3 l=lit(c.rgb,c.a,q,R);o=vec4(l*uSkin.x,c.a*uSkin.y)*r;}`, 'skin');
    const ember = Kit.program(gl, `${HEAD}uniform vec2 uE0;uniform float uER;out vec2 d;void main(){d=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;gl_Position=place(uE0+d*uER);}`, `${HEAD}uniform vec4 uEm;uniform vec3 uBg;in vec2 d;out vec4 o;void main(){float r=length(d);if(r>1.)discard;float f=exp(-r*r*7.)-.0009,c=exp(-r*r*90.);if(uLight.z>.5){float a=clamp(f*uEm.x*.55+c*uEm.x,0.,1.);o=vec4(mix(uAcc,uAcc*.55,c)*a*.8,a);}else o=vec4((uAcc*f*.55+mix(uAcc,vec3(1.),.6)*c)*uEm.x,0.);}`, 'ember');
    const vao = gl.createVertexArray(), eb = gl.createBuffer(), none = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); gl.bindVertexArray(null);

    // ---- what moves her
    const U = { head: new Float32Array(9), late: new Float32Array(9), body: new Float32Array(4), sway: new Float32Array(4), jaw: new Float32Array(4), touch: new Float32Array(4), state: new Float32Array(4), V: new Float32Array(33), E: new Float32Array(33), part: new Float32Array(6), light: new Float32Array(3), you: new Float32Array(3), bg: new Float32Array(3), gaze: new Float32Array(4), lid: new Float32Array(3) }, PART = ['mind', 'eyes', 'voice', 'tone', 'hear', 'draw'], G = {};
    const rot = (o, yaw, pitch, roll) => { const a = yaw * PI / 180, b = pitch * PI / 180, c = roll * PI / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c); o[0] = cc * ca - sc * sb * sa; o[1] = sc * ca + cc * sb * sa; o[2] = -cb * sa; o[3] = -sc * cb; o[4] = cc * cb; o[5] = sb; o[6] = cc * sa + sc * sb * ca; o[7] = sc * sa - cc * sb * ca; o[8] = cb * ca; };
    const lag = (k, goal, f, z, dt) => { G[k + 'v'] += ((goal - G[k]) * f * f - 2 * z * f * G[k + 'v']) * dt; G[k] += G[k + 'v'] * dt; };
    function reset() { Object.assign(G, { t: 0, br: 1.1, breath: 0, calmHead: 0, lean: 0, live: 1, first: true, y: 0, yv: 0, p: 0, pv: 0, r: 0, rv: 0, star: 0, wake: 0, down: 0 }); for (const k in U) U[k].fill(0); U.sway.set([.4, 1.9, 3.1, 5.2]); }
    // by day she is dark on light, and every line that passes a point on the paper is a flash there: the closer her pieces lie and the more of the frame her head fills, the less she turns it, and the more her mouth follows the phrase and not each syllable
    const lines = bare ? (() => { const D = look.data, W = pack.w, H = pack.h, on = (x, y) => { const i = (y * W + x) * 4; return max(D[i], D[i + 1], D[i + 2]) > 56; }; let n = 0, m = 0; for (let y = 1; y < H; y += 2) for (let x = 1; x < W; x++) if (hypot((x - eyesX) * .9, y - at.line - .22 * L) < L) { m++; if (on(x, y) && !on(x - 1, y)) n++; } return n / max(1, m) * L * L / H; })() : 0, still = min(1, 1.1 / max(.01, lines)), phrase = clamp((lines - .6) / .6), heavy = clamp((lines - 2) / 6) /* a head that fills the frame, all of it pieces: her chin takes half of them along */;
    function step(s) {
      const lively = mix(.15, 1.85, S.life), dt = s.dt, t = G.t += dt, ease = r => 1 - exp(-dt * r), first = G.first; G.live += ((s.calm ? 0 : 1) - G.live) * (first ? 1 : ease(2)); G.s = s; G.wake = s.wake;
      G.br += dt / (mix(5.5, 4.4, s.wake) + .8 * noise(t * .11, 5) - .5 * s.voice.on); const ph = G.br % 1, b = ph < .42 ? smooth(0, .42, ph) : 1 - smooth(.42, .95, ph); G.breath += ((b * 2 - 1) * mix(.5, 1, G.live) - G.breath) * (first ? 1 : ease(9)); G.calmHead += (G.breath - G.calmHead) * ease(2.6); G.lean += (s.hear.on - G.lean) * ease(2.4); U.body[0] = G.breath * lively; U.body[1] = G.calmHead * lively; U.body[2] = G.lean; U.body[3] = G.live * lively;
      // a turned head wakes looking at whoever is there and then turns to its side; a bowed one comes up from lower, a lifted one is lifted last
      const come = bare ? (1 - smooth(.66, 1, s.wake)) * (1 - s.light.day) : 0, turn = mix(.7, 1.05, S.life) * mix(1, still, s.light.day), yaw = s.head.yaw * turn - at.yaw * 15 * come, pitch = (s.head.pitch - s.hear.on * .8) * turn - (at.pitch > 0 ? 9 : at.pitch < 0 ? 15 : 0) * come, roll = s.head.roll * turn, slow = first ? 0 : .85 * busy; rot(U.head, mix(yaw, G.y, slow), mix(pitch, G.p, slow), mix(roll, G.r, slow)); if (first) { G.y = yaw; G.p = pitch; G.r = roll; } lag('y', yaw, 4.2, .42, dt); lag('p', pitch, 4.6, .45, dt); lag('r', roll, 3.4, .4, dt); rot(U.late, G.y, G.p, G.r);
      for (let i = 0; i < 4; i++) U.sway[i] += dt * ([.42, .23, .37, .19][i] + .15 * noise(t * .12, 21 + i)) * (1 + .5 * s.voice.on);
      // her mouth: how far it opens is a slider, that it closes on m, b and p is not
      U.jaw[0] = Math.pow(s.mouth.open, .85) * (bare ? .95 : mix(.10, .85, S.mouth) * (1 - .4 * busy)) * min(1, .30 * L / mo.height); U.jaw[1] = s.mouth.wide * (1 - .5 * s.mouth.press); U.jaw[2] = s.mouth.round; U.jaw[3] = s.mouth.press; { const slow = phrase * s.light.day, r = first ? 1 : 1 - exp(-dt * mix(6, 3.6, heavy)); U.jaw[0] *= 1 - .22 * heavy * s.light.day; for (let i = 0; i < 4; i++) { G['j' + i] = mix(first ? U.jaw[i] : G['j' + i], U.jaw[i], r); U.jaw[i] = mix(U.jaw[i], G['j' + i], slow); } }
      U.lid[0] = clamp(s.eyes.left - .10 * max(0, s.brow) * (1 - s.eyes.left)); U.lid[1] = clamp(s.eyes.right - .10 * max(0, s.brow) * (1 - s.eyes.right)); U.gaze[0] = s.eyes.x * .42; U.gaze[1] = -s.eyes.y * .26; U.gaze[2] = .22 * s.voice.beat + .18 * s.think + .10 * s.hear.on; U.gaze[3] = bare ? s.brow : 0;
      const hist = s.voice.hist, ear = s.hear.hist, calm = (h, j) => { let v = 0, n = 0; for (let k = -6; k <= 6; k++) { const q = 7 - abs(k), i = j + k; if (i >= 0 && i < h.length) { v += h[i] * q; n += q; } } return v / n; }; for (let i = 0; i < 33; i++) { const k = i * 1.35, j = min(61, k | 0), a = calm(hist, j), e = (ear[j] + ear[j + 1] + ear[j + 2] + ear[max(0, j - 1)]) / 4; U.V[i] = (1 - .5 * busy) * (1 - exp(-1.6 * a)) * exp(-i / 15) * smooth(-2, 5, i) + .06 * s.voice.on * exp(-i / 10); U.E[i] = (.22 * s.hear.on + .8 * e) * exp(-i / 13); }
      U.touch[0] = s.touch.x; U.touch[1] = s.touch.y; U.touch[2] = s.touch.on * G.live; U.state[0] = s.voice.on; U.state[1] = s.think; U.state[2] = s.hear.on; U.state[3] = G.breath; for (let i = 0; i < 6; i++) U.part[i] = s.parts[PART[i]]; U.light[0] = s.light.night; U.light[1] = s.light.dusk; U.light[2] = s.light.day; U.you.set(s.col.you); U.bg.set(s.col.bg); G.star += (max(s.voice.loud, s.hear.loud * .8) - G.star) * ease(12); G.first = false;
      if (bare) return; gl.bindFramebuffer(gl.FRAMEBUFFER, T.S.f); gl.viewport(0, 0, box[2], box[3]); gl.useProgram(sheet.p); wear(sheet); const u = sheet.u; gl.uniform4fv(u.uEye, eyeU); gl.uniform4fv(u.uIris, irisU); gl.uniform3fv(u.uLid, U.lid); gl.uniform4fv(u.uGaze, U.gaze); gl.uniform1f(u.uOther, other ? 1 : 0); Kit.cover(gl); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.S.t); gl.generateMipmap(gl.TEXTURE_2D);
    }
    const eyeU = new Float32Array([e0.x[0], e0.x[1], ey[0], 0, e1.x[0], e1.x[1], ey[1], 0]), irisU = new Float32Array([...e0.iris, 0, ...e1.iris, 0]);
    /** Gives a program in use everything it may ask for. */
    function wear(P_, v) {
      const u = P_.u; if (v) Kit.place(gl, u, v); const tex = P_ === sheet ? [['uA', T.A], ['uB', T.B], ['uN', T.N]] : [['uA', T.A], ['uS', T.S], ['uR', T.R], ['uN', T.N]]; tex.forEach(([n, x], i) => { if (u[n] && x) Kit.bind(gl, u, n, i, x); });
      gl.uniform2f(u.uSize, w, h); gl.uniform2f(u.uPiv, mix(P.chin[0], at.face[0], .5), P.chin[1] + .12 * L); gl.uniform2fv(u.uHeart, P.heart); gl.uniform2fv(u.uCrown, P.crown); gl.uniform2fv(u.uFace, at.face); gl.uniform4fv(u.uBox, box); gl.uniform4f(u.uMo, mo.x[0], mo.x[1], seam, mo.end); gl.uniform4fv(u.uJaw, U.jaw); gl.uniform4fv(u.uBody, U.body); gl.uniform4fv(u.uSway, U.sway); gl.uniform4fv(u.uTouch, U.touch); gl.uniform4fv(u.uState, U.state); gl.uniformMatrix3fv(u.uHead, false, U.head); gl.uniformMatrix3fv(u.uLate, false, U.late); gl.uniform3fv(u.uAcc, acc); gl.uniform3fv(u.uYou, U.you); gl.uniform3fv(u.uLight, U.light); gl.uniform1f(u.uL, L); gl.uniform1f(u.uT, G.t); gl.uniform1f(u.uWake, G.wake); gl.uniform1fv(u.uV, U.V); gl.uniform1fv(u.uE, U.E); gl.uniform1fv(u.uPart, U.part); gl.uniform1f(u.uAll, U.part.every(x => x > .999) ? 1 : 0);
      if (v) { gl.uniform3fv(u.uBg, U.bg); gl.uniform1f(u.uK, v.to[2]); gl.uniform2f(u.uRest, P.heart[0], rest(v)); }
    }
    /** Where her ember lies while she sleeps: in her chest, or a little higher when the frame ends above it. */
    const rest = v => { const foot = (v.H - v.to[1]) / v.to[2]; if (bare) return made.heart === 'none' ? foot - .60 * L : min(P.heart[1], foot - .60 * L); /* the ground she sleeps on lies below her heart and always inside the frame */ return foot < P.heart[1] + .22 * L ? foot - .24 * L : P.heart[1]; };
    const over = () => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); };
    /** Her picture itself, as one soft skin. light, cover: how much of it; rise: when it comes while she wakes */
    function drawSkin(v, light, cover, rise) { if (G.wake <= rise[0]) return; gl.useProgram(skin.p); wear(skin, v); gl.uniform4f(skin.u.uSkin, light, cover, 0, 0); gl.uniform2fv(skin.u.uRise, rise); over(); gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, ix.length, gl.UNSIGNED_SHORT, 0); }
    /** The small light in her chest: all that is awake of her while she sleeps */
    function drawEmber(v) { const sleep = 1 - smooth(.02, .3, G.wake), wk = exp(-(((G.wake - .12) / .09) ** 2)), tone = mix(.25, 1, U.part[3]) * (bare && !U.light[2] ? mix(.8, 1.7, smooth(.5, .9, G.wake)) : 1), e = (mix(mix(.10, .55, S.glow), .62 + .30 * G.breath, sleep) + wk * .9 + G.star * .7 * mix(.4, 1, S.glow)) * tone, r = L * (mix(bare ? .27 : .42, .30 + .05 * G.breath, sleep) + .35 * wk + .16 * G.star); gl.useProgram(ember.p); wear(ember, v); if (bare) U.light[2] > .5 ? gl.uniform3f(ember.u.uAcc, .93, .55, .10) : gl.uniform3f(ember.u.uAcc, mix(acc[0], 1, .6), mix(acc[1], .66, .6), mix(acc[2], .30, .6)); /* the one warm light in her */ gl.uniform2f(ember.u.uE0, P.heart[0], mix(P.heart[1], rest(v), sleep)); gl.uniform1f(ember.u.uER, r * max(1, .05 / v.to[2])); gl.uniform4f(ember.u.uEm, max(0, e), 0, 0, 0); over(); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    const spots = { mouth: [mouthX, seam], eyes: [eyesX, line], heart: P.heart, crown: P.crown };
    function where(k) { const p = spots[k]; if (!p) return null; const z = R.at(p[0], p[1], 0) * L, hd = R.at(p[0], p[1], 1), px = mix(P.chin[0], at.face[0], .5), py = P.chin[1] + .12 * L, x = p[0] - px, y = p[1] - py, m = U.head, X = m[0] * x + m[3] * y + m[6] * z, Y = m[1] * x + m[4] * y + m[7] * z; return m[0] ? [mix(p[0], px + X, hd), mix(p[1], py + Y, hd)] : p.slice(); }
    function free() { Kit.drop(gl, ...Object.values(T)); for (const p of [sheet, skin, ember]) if (p) gl.deleteProgram(p.p); gl.deleteVertexArray(vao); gl.deleteVertexArray(none); gl.deleteBuffer(eb); }
    reset(); return { at, made, look, eyeU, irisU, rest, busy, share: steps / max(1, looked), R, T, U, G, S, L, HEAD, pre, alpha, acc, box, none, wear, over, step, reset, drawSkin, drawEmber, where, free };
  };
  /** Floats as half floats, for textures every card can smooth. */
  const f32 = new Float32Array(1), i32 = new Int32Array(f32.buffer); function toHalf(a) { const o = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) { f32[0] = a[i]; const x = i32[0], s = x >> 16 & 0x8000, e = (x >> 23 & 255) - 112, m = x >> 13 & 0x3ff; o[i] = e <= 0 ? s : e >= 31 ? s | 0x7bff : s | e << 10 | m; } return o; }
  M.toHalf = toHalf;

  /** A being the host can load, out of a checked package. key: what she is called on this page. */
  M.being = function (pack, key, change = {}) {
    const p = { ...pack, settings: pack.settings && { ...pack.settings, ...change.settings }, mould: change.mould || pack.mould }, [a, b] = p.places.eyes, L = sizeOf(p.places), m = p.places.mouth, cx = ((a.iris[0] + b.iris[0]) / 2 + (m.x[0] + m.x[1]) / 2) / 2;
    return { w: p.w, h: p.h, picture: key, lights: ['night', 'dusk', 'day'], only: { night: [], day: [] }, face: [cx, (a.iris[1] + b.iris[1]) / 2 + .25 * L, L * 1.05], eyes: [a, b].map(e => [e.iris[0], e.iris[1], (e.x[1] - e.x[0]) / 2, Math.max(4, (e.shut[4] - e.rim[4]) / 2)]), mouth: [(m.x[0] + m.x[1]) / 2, m.seam[4]], pack: p, async make(gl, env) { const body = await M.body(gl, env, p); return M.moulds[p.mould](gl, env, p, body); } };
  };
  M.moulds = M.moulds || {};
})();
