// sky: northern light that has come down and wound itself into somebody.
// She is not a picture that is bent. She is a curtain, as an aurora is one: 71 hems (sharp lines of light) and 8 500 rays that stand on them, real curves drawn at the size of the screen,
// over a soft body of light. A ray flares as a whole, because every point of it knows its foot. Everything that travels (voice, waves, fronts of light) runs along the hems, measured from her throat.
// By night she gives light, by day (look: 'day') she takes it: the same curves, waves and signals, but every ray is a stroke of pigment. Light adds up as density, 1 - exp(-density); pigment adds up in the same way,
// exp(-density) is what it leaves of the paper. So both forms share everything but the last step, their own data and what is drawn inside eyes and lips.
// Galaxy, stars and gaze were taken out of the picture and are drawn on their own: the stars stand far behind her. How all this is taken from the picture: prep/.
(window.AVATAR = window.AVATAR || {}).sky = {
  w: 1122, h: 1402, picture: 'sky', lights: ['night', 'dusk', 'day'],
  face: [562, 545, 292], sign: [562, 420, 430], eyes: [[443, 477, 62, 26], [682, 477, 62, 26]], mouth: [563, 684],
  data: [], only: { night: ['data/lines.js', 'data/maps.js', 'data/pictures.js', 'data/stars.js'], day: ['data/day-lines.js', 'data/day-maps.js', 'data/day-pictures.js', 'data/day-stars.js', 'data/day-skin.js'] },
  async make(gl, { data, Kit, noise, random, deep, card, look }) {
    const day = look === 'day', by = (d, n) => day ? d : n, get = k => data[by('day-' + k, k)]; // by(day, night)
    const { mix, clamp, smooth } = Kit, weak = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(card || '');
    const X0 = -280, CW = 1682, CH = 1622, G = 8, MW = 211, MH = 203; // the canvas she stands on is larger than the picture: her cloak goes on

    // ---------- programs: all are handed to the driver at once, so that nobody waits for one after the other ----------
    const programs = [], make = (vs, fs, name) => { const P = { p: gl.createProgram(), u: {}, vs, fs, name }; for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); gl.attachShader(P.p, x); gl.deleteShader(x); } gl.linkProgram(P.p); programs.push(P); return P; };
    async function ready() {
      const par = gl.getExtension('KHR_parallel_shader_compile'); for (const P of programs) { while (par && !gl.isContextLost() && !gl.getProgramParameter(P.p, par.COMPLETION_STATUS_KHR)) await new Promise(r => setTimeout(r, 5));
        if (!gl.getProgramParameter(P.p, gl.LINK_STATUS)) { Kit.program(gl, P.vs, P.fs, P.name); throw new Error(P.name + ': the program does not link'); }
        for (let i = 0; i < gl.getProgramParameter(P.p, gl.ACTIVE_UNIFORMS); i++) { const k = gl.getActiveUniform(P.p, i).name; P.u[k.replace('[0]', '')] = gl.getUniformLocation(P.p, k); } const b = gl.getUniformBlockIndex(P.p, 'Her'); if (b !== gl.INVALID_INDEX) gl.uniformBlockBinding(P.p, b, 0); P.vs = P.fs = ''; }
    }

    // ---------- unpack ----------
    const [raw, mraw, sraw, bodyT, lidsT, discT, skinT] = await Promise.all([Kit.bytes(get('lines'), true), Kit.bytes(get('maps'), true), Kit.bytes(get('stars'), true), Kit.image(gl, get('body')), Kit.image(gl, get('lids')), Kit.image(gl, get('galaxy')), day && Kit.image(gl, data['day-skin'])]);
    const dv = new DataView(raw.buffer, raw.byteOffset), nl = dv.getUint32(0, true), np = dv.getUint32(4, true), nh = dv.getUint32(8, true); let at = 12;
    const len = new Uint16Array(raw.slice(at, at + nl * 2).buffer); at += nl * 2; const plane = () => { const p = raw.subarray(at, at + np); at += np; return p; };
    const xy = [0, 1].map(() => { const a = plane(), b = plane(), c = plane(), o = new Int32Array(np); let k = 0; for (let l = 0; l < nl; l++) { let v = 0, d = 0; for (let i = 0; i < len[l]; i++, k++) { const z = a[k] | b[k] << 8 | c[k] << 16, s = z & 1 ? -(z + 1) / 2 : z / 2; if (i === 0) v = s; else { d = i === 1 ? s : d + s; v += d; } o[k] = v; } } return o; });
    const undo = () => { const p = plane(), o = new Uint8Array(np); let k = 0; for (let l = 0; l < nl; l++) { let v = 0; for (let i = 0; i < len[l]; i++, k++) o[k] = v = i ? v + p[k] & 255 : p[k]; } return o; }, amp = [0, 1, 2, 3].map(undo), hue = [0, 1, 2].map(undo);
    const half = new Uint16Array(mraw.buffer.slice(mraw.byteOffset, mraw.byteOffset + mraw.byteLength)), cells = MW * MH * 4, mapA = Kit.texture(gl, { w: MW, h: MH, as: 'rgba16f', data: half.subarray(0, cells) }), mapB = Kit.texture(gl, { w: MW, h: MH, as: 'rgba16f', data: half.subarray(cells, cells * 2) });

    // the hem of her hood as one line, from her breast over the brow to her neck: for every place how far it is and where along it. By day she is drawn along it
    const hemT = day && (() => {
      const P = [558,950,568,949,624,922,677,898,725,882,810,855,834,846,856,836,879,823,892,813,907,798,917,783,924,768,931,732,930,696,925,681,919,665,906,638,880,598,851,560,834,535,803,484,786,450,747,359,732,331,710,294,697,278,676,252,660,236,638,217,617,201,591,184,570,173,562,170,558,170,544,175,525,184,496,203,473,220,439,252,423,269,404,293,382,327,372,346,326,446,302,490,277,529,254,562,210,620,190,652,177,678,168,708,167,714,167,747,175,779,182,794,192,809,206,824,232,845,243,850,292,878,327,902,339,914,351,927,363,944,372,962], n = P.length / 2, far = [0], out = new Uint16Array(MW * MH * 2), dist = new Float32Array(MW * MH), along = new Float32Array(MW * MH), blur = new Float32Array(MW * MH), f = new Float32Array(1), i = new Uint32Array(f.buffer), half = x => { f[0] = Math.max(x, 1e-4); return (i[0] >> 13) - 0x1c000; };
      for (let j = 1; j < n; j++) far.push(far[j - 1] + Math.hypot(P[j * 2] - P[j * 2 - 2], P[j * 2 + 1] - P[j * 2 - 1]));
      for (let y = 0, o = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const px = X0 + x * G, py = y * G; let best = 1e9, at = 0; for (let j = px < 560 && py < 1010 ? 12 : 1; j < n; j++) { const ax = P[j * 2 - 2], ay = P[j * 2 - 1], dx = P[j * 2] - ax, dy = P[j * 2 + 1] - ay, t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)), d = Math.hypot(px - ax - t * dx, py - ay - t * dy); if (d < best) { best = d; at = far[j - 1] + t * (far[j] - far[j - 1]); } } dist[o] = best; along[o++] = at / far[n - 1]; }
      for (let k = 0; k < 6; k++) { const a = k ? blur : along, b = Float32Array.from(a), R = 3, st = k & 1 ? MW : 1; for (let y = R; y < MH - R; y++) for (let x = R; x < MW - R; x++) { const i = y * MW + x; let t = 0; for (let j = -R; j <= R; j++) t += b[i + j * st]; blur[i] = t / (2 * R + 1); } if (!k) for (let i = 0; i < along.length; i++) if (!blur[i]) blur[i] = along[i]; } // where two stretches of the hem are equally near, their times run into each other
      for (let i = 0; i < along.length; i++) { out[i * 2] = half(dist[i] / 100); out[i * 2 + 1] = half(mix(along[i], blur[i], smooth(10, 50, dist[i]))); }
      return Kit.texture(gl, { w: MW, h: MH, as: 'rg16f', data: out });
    })();

    // ---------- the curves: two corners per point, one strip per line, hems first, then the strongest rays first ----------
    // a corner: x y (canvas points x 32) | core narrow, wide, flank right, left | r g b, kind | foot x y | way up from the foot, own numbers | direction
    const SIZE = 24, buf = new ArrayBuffer(np * 2 * SIZE), u16 = new Uint16Array(buf), u8 = new Uint8Array(buf), i8 = new Int8Array(buf), idx = new Uint32Array(np * 2 + nl), upto = new Uint32Array(nl + 1); {
      const R = random(11); let k = 0, q = 0, v = 0; for (let l = 0; l < nl; l++) { const n = len[l], hem = l < nh ? 1 : 0, r1 = R() * 255 | 0, r2 = R() * 255 | 0, fx = xy[0][k], fy = xy[1][k]; let arc = 0; for (let i = 0; i < n; i++, k++) { const a = i ? k - 1 : k, b = i < n - 1 ? k + 1 : k, dx = xy[0][b] - xy[0][a], dy = xy[1][b] - xy[1][a], L = Math.hypot(dx, dy) || 1; if (i) arc += Math.hypot(xy[0][k] - xy[0][k - 1], xy[1][k] - xy[1][k - 1]) / 32;
        for (let s = 0; s < 2; s++) { const e = (k * 2 + s) * SIZE; u16[e / 2] = xy[0][k]; u16[e / 2 + 1] = xy[1][k]; for (let c = 0; c < 4; c++) u8[e + 4 + c] = amp[c][k]; for (let c = 0; c < 3; c++) u8[e + 8 + c] = hue[c][k]; u8[e + 11] = hem * 255; u16[e / 2 + 6] = hem ? xy[0][k] : fx; u16[e / 2 + 7] = hem ? xy[1][k] : fy; u16[e / 2 + 8] = Math.min(65535, arc * 32); u8[e + 18] = r1; u8[e + 19] = r2; i8[e + 20] = Math.round(dx / L * 127); i8[e + 21] = Math.round(dy / L * 127); idx[q++] = v++; } } idx[q++] = 0xffffffff; upto[l + 1] = q; } }
    const vb = Kit.buffer(gl, new Uint8Array(buf)), eb = gl.createBuffer(), va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    for (const [i, n, t, o] of [[0, 2, gl.UNSIGNED_SHORT, 0], [1, 4, gl.UNSIGNED_BYTE, 4], [2, 4, gl.UNSIGNED_BYTE, 8], [3, 2, gl.UNSIGNED_SHORT, 12], [4, 1, gl.UNSIGNED_SHORT, 16], [5, 2, gl.UNSIGNED_BYTE, 18], [6, 2, gl.BYTE, 20]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, true, SIZE, o); } gl.bindVertexArray(null);
    // the body hangs on a net, a knot every 12 points, finer than any wave
    const GAP = 12, NX = Math.floor(CW / GAP) + 2, NY = Math.floor(CH / GAP) + 2, net = new Uint16Array((NY - 1) * (NX * 2 + 1)); { let q = 0; for (let y = 0; y < NY - 1; y++) { for (let x = 0; x < NX; x++) { net[q++] = y * NX + x; net[q++] = (y + 1) * NX + x; } net[q++] = 0xffff; } } const nb = gl.createBuffer(), vn = gl.createVertexArray(); gl.bindVertexArray(vn); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, nb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, net, gl.STATIC_DRAW); gl.bindVertexArray(null);
    const empty = gl.createVertexArray();
    // stars: x y, how bright, how large | colour, kind (1 in the galaxy's disc, in coordinates of the disc; 0 free, 2 only seen while she sleeps) | own number, and which of the wandering ones it is
    const SF = new Float32Array(sraw.buffer.slice(sraw.byteOffset, sraw.byteOffset + sraw.byteLength)), DISC = SF.subarray(0, 5), NS = (SF.length - 8) / 8, MORE = by(22, 230), NW = 16, SV = new Float32Array((NS + MORE) * 10), away = []; {
      const R = random(5); let w = 0; for (let i = 0; i < NS + MORE; i++) { const o = i * 10; if (i < NS) { const p = SF.subarray(8 + i * 8, 16 + i * 8), r = Math.hypot(p[0], p[1]); for (let c = 0; c < 8; c++) SV[o + c] = p[c]; SV[o + 9] = -1; if (p[7] > .5 && r > 34 && r < 118 && w < NW) { SV[o + 9] = w++; away.push([p[0], p[1], Math.min(1.7, p[2] * 1.5), R()]); } } else { const a = R() * 6.283, r = 180 + 700 * Math.sqrt(R()), m = .10 + 1.1 * R() ** 7, b = R(); SV.set([562 + Math.cos(a) * r * 1.15, 560 + Math.sin(a) * r * .74, m, .75 + .35 * R(), .75 + .3 * b, .85 + .1 * b, 1.35 - .3 * b, 2], o); SV[o + 9] = -1; if (day) { const f = (i - NS + .5) / MORE, t = i * 2.39996, q = Math.sqrt(f); SV.set([562 + Math.cos(t) * q * 620 + 40 * m, 470 + Math.sin(t) * q * 430, 1.1 + 1.2 * R(), 1.1 + 1.3 * R() ** 3, 1.05, 1.32, .37, 2], o); } } SV[o + 8] = R(); } }
    const sb = Kit.buffer(gl, SV), vs_ = gl.createVertexArray(); gl.bindVertexArray(vs_); gl.bindBuffer(gl.ARRAY_BUFFER, sb); for (const [i, n, o] of [[0, 4, 0], [1, 4, 16], [2, 2, 32]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);

    // ---------- what all her parts share ----------
    // uT: time of the wind, time of the light, strength of the wind, breath. uHead, uLate: yaw, pitch, roll now and a moment ago (the cloak follows late), lean. uWake: how far awake, 1 waking or -1 falling asleep, front of light, its strength.
    // uMouth: opening in points, how wide, how round, pressed. uVoice: on, loud, beat, breath of light. uEyes: closed left, right, x, y. uMore: brow, listening, thinking, very small on the screen.
    // uPartA: mind, eyes, voice, tone. uPartB: hear, draw, all together, strength of the body. uYou: the colour of the person. uTouch: x, y, strength. uSky: how far the galaxy has turned, how far its arms reach, its light, light of the free stars
    const HER = `layout(std140) uniform Her{vec4 uT,uHead,uLate,uWake,uMouth,uVoice,uEyes,uMore,uPartA,uPartB,uYou,uTouch,uSky;mat3 uDusk;};
uniform sampler2D PAST,MAPA,MAPB;
float hash1(float n){uint x=uint(int(n))*1597334673u;x^=x>>15;x*=2246822519u;x^=x>>13;return float(x)*(2./4294967295.)-1.;}
float n1(float x,float s){float i=floor(x),f=x-i;f=f*f*f*(f*(f*6.-15.)+10.);i+=floor(s*911.);return mix(hash1(i),hash1(i+1.),f);}
float h2(ivec2 p){uint n=uint(p.x)*1597334673u^uint(p.y)*3812015801u;n^=n>>15;n*=2246822519u;n^=n>>13;return float(n)*(2./4294967295.)-1.;}
float n2(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*f*(f*(f*6.-15.)+10.);ivec2 c=ivec2(i);return mix(mix(h2(c),h2(c+ivec2(1,0)),f.x),mix(h2(c+ivec2(0,1)),h2(c+ivec2(1,1)),f.x),f.y);}
float said(float s){return textureLod(PAST,vec2((clamp(s,0.,1.55)*40.+.5)/64.,.25),0.).r;} // how loud she was s seconds ago
float ear(float s){return textureLod(PAST,vec2((clamp(s,0.,1.55)*40.+.5)/64.,.75),0.).r;}  // and the person
vec4 mapA(vec2 p){return textureLod(MAPA,((p-vec2(${X0}.,0.))/${G}.+.5)/vec2(${MW}.,${MH}.),0.);} // way/1000, loose, side
vec4 mapB(vec2 p){return textureLod(MAPB,((p-vec2(${X0}.,0.))/${G}.+.5)/vec2(${MW}.,${MH}.),0.);} // foot/1000, way up the ray/100, light
${by(`const vec3 LUM=vec3(.3,.45,.25),TEA=vec3(.46,1.12,2.0);vec3 warm(vec3 h,float w){float l=dot(h,LUM);float k=min(.95,w*1.35);return h*(1.-k)*(1.-k)+(TEA*.86*l+.10*h)*k*(1.+.35*(1.-k));}`,`const vec3 LUM=vec3(.25,.4,.35);vec3 warm(vec3 h,float w){float l=dot(h,LUM);vec3 y=-log(1.-min(uYou.rgb,vec3(.97))*.93);y/=dot(y,LUM);return mix(h,l*y*1.15,min(.92,w*1.15))*(1.+.7*w);}`)}
float blob(vec2 p,float x,float y,float a,float b){vec2 q=(p-vec2(x,y))/vec2(a,b);return exp(-dot(q,q));}\n`;
    // the mouth: how a point of her face moves when the lips part. Forwards for the curves, backwards for the picture
    const MX = by('559.3', '563.5'), LIPS = `${by('const float PART[18]=float[18](687.3,686.8,685.6,684.4,683.8,683.7,683.9,684.5,685.1,685.6,685.9,685.9,685.5,684.5,683.,681.2,680.2,680.);float parting(float x){float i=min(abs(x-559.3)/5.,16.99),f=fract(i);int k=int(i);return mix(PART[k],PART[k+1],f);}', 'float parting(float x){float u=abs((x-563.5)/75.);return 684.-4.5*pow(min(u,1.15),6.)+2.*exp(-(x-562.)*(x-562.)/50.);}')}
float gap(float u){float e=clamp((uMouth.y-1.)*5.,0.,1.);u=abs(u)/mix(mix(.96,.99,e),.87,uMouth.z);return u<1.?pow(1.-u*u,mix(mix(${by('.72', '1.05')},.70,e),.55,uMouth.z)):0.;}
float lift(float u){return ${by('.34*uMouth.x*smoothstep(.10,1.,abs(u))*(1.-smoothstep(1.,2.1,abs(u)))', '')}-5.*clamp((uMouth.y-1.)*5.,0.,1.)*smoothstep(.35,1.,abs(u))*(1.-smoothstep(1.,2.2,abs(u)));} // the corners rise when she smiles an ee
bool nearLips(vec2 p){return abs(p.x-563.)<215.&&p.y>590.&&p.y<930.;}
vec2 lips(vec2 p){float y=p.y-parting(p.x),u=(p.x-${MX})/75.,s=uMouth.y-1.;vec2 d=vec2((p.x-${MX})*s*exp(-y*y/2200.)*(1.-smoothstep(.95,2.7,abs(u))),0.);
if(y>=0.)d.y=.74*uMouth.x*mix(gap(u),.86*exp(-u*u/4.)*(1.-smoothstep(1.5,2.8,abs(u))),smoothstep(0.,64.,y))*(1.-smoothstep(120.,240.,y));else d.y=-.26*uMouth.x*gap(u)*(1.-smoothstep(-22.,-66.,y));
d.y+=lift(u)*exp(-y*y/700.);d.y-=y*.30*uMouth.w*exp(-y*y/420.)*(1.-smoothstep(.75,1.3,abs(u)));return d;}${by('vec2 skin(vec2 p){vec2 d=lips(p);if(uMouth.y<1.)d.x=0.;return d;}', '')}\n`;
    const BODY = `float faceness(vec2 p){vec2 q=(p-vec2(562.,590.))/vec2(224.,p.y<590.?250.:216.);return 1.-smoothstep(.80,1.06,length(q));}
float depth(vec2 p){vec2 q=(p-vec2(562.,592.))/vec2(222.,p.y<592.?330.:216.);float r=dot(q,q),h=length((p-vec2(562.,540.))/vec2(225.,290.));return (r<1.?98.*pow(1.-r,.75):0.)+34.*blob(p,562.,592.,26.,62.)+46.*smoothstep(1.,1.22,h)-105.*smoothstep(1.22,1.95,h);}
float curtain(vec2 p,vec4 a){float t=uT.x,w=a.x*(1.-2.*smoothstep(400.,724.,p.x))+p.x*.0004;return 17.*n1(w*3.1-t*.26,.31)+6.5*n1(w*7.3-t*.43+p.y*.002,.57);}
vec2 body(vec2 o,vec4 a){vec2 p=o;float l=a.y;if(nearLips(o))p+=${by('skin(o)', 'lips(o)')};
float f=faceness(o);p.y-=uMore.x*9.*(blob(o,440.,418.,82.,30.)+blob(o,686.,418.,82.,30.));
p+=a.zw*curtain(o,a)*l*uT.z*mix(.34,1.,smoothstep(40.,330.,o.y));p.y+=3.*n1(a.x*4.-uT.x*.19,.83)*l*uT.z;
float b=smoothstep(840.,1120.,o.y);p+=uT.w*vec2((o.x-562.)*.0075*b,-2.6*b*smoothstep(1560.,1200.,o.y)-1.1*(1.-b));
vec2 d=p-uTouch.xy;float q=dot(d,d);p+=d*exp(-q/9000.)*uTouch.z*.16*l;
float h=smoothstep(1010.,800.,o.y);vec3 v=mix(uHead.xyz,uLate.xyz,l)*h*(1.-.35*l),s=sin(v),c=cos(v);float z=depth(o);vec2 m=vec2(562.,600.),n=vec2(562.,905.);d=p-m;p=m+vec2(d.x*c.x+z*s.x,d.y*c.y-z*s.y);d=p-n;p=n+vec2(d.x*c.z-d.y*s.z,d.x*s.z+d.y*c.z);
return vec2(562.,980.)+(p-vec2(562.,980.))*(1.+uHead.w);}
// ---------- the light in the rays: slow broad fronts that drift along the hems, finer ones inside them. foot: where the ray stands, s: how far up it we are
float fronts(vec2 foot,float s){float t=uT.y;vec2 q=vec2(foot.x+foot.y*.35,foot.y-foot.x*.2);float a=n2(vec2(q.x/190.-t*.050,q.y/330.+t*.047)),b=n2(vec2(q.x/58.+t*.071,q.y/210.-t*.09)+31.);return (a*.95+b*.60)*(.42+.58*smoothstep(0.,190.,s));}
// how bright this place is now
float lit(vec2 o,vec4 a,vec4 b){float f=faceness(o),way=a.x*1000.,g=exp(uT.z*fronts(b.xy*1000.,b.z*100.)*mix(.52,.10,f));
float x=(way-uWake.z)/85.;g*=1.+uWake.w*exp(-x*x)*(1.-f);
if(uPartB.z<.999){vec2 q=(o-vec2(562.,300.))/vec2(170.,120.);float m=exp(-dot(q,q)*.8),e=blob(o,443.,470.,95.,60.)+blob(o,682.,470.,95.,60.),v=blob(o,562.,690.,110.,80.)+blob(o,562.,850.,130.,80.),c=blob(o,562.,1040.,230.,110.),y=smoothstep(200.,290.,abs(o.x-562.))*smoothstep(250.,420.,o.y)*smoothstep(900.,800.,o.y),r=smoothstep(180.,330.,abs(o.x-562.))*smoothstep(930.,1010.,o.y)+smoothstep(1130.,1240.,o.y);
g*=mix(.20,1.,(m*uPartA.x+e*uPartA.y+v*uPartA.z+c*uPartA.w+y*uPartB.x+r*uPartB.y+.05*uPartB.z)/(m+e+v+c+y+r+.05));}
if(uVoice.x>.002){float v=said(way/560.),n=exp(-pow((o.x-562.)/120.,2.))*smoothstep(${by('745.,860.', '590.,700.')},o.y)*(1.-smoothstep(930.,1050.,o.y));g*=1.+uVoice.x*(${by('.78', '1.15')}*v*sqrt(v)-.10)*mix(1.,${by('.16', '.30')},f)*(1.-.30*smoothstep(300.,800.,way))+uVoice.x*said(max(0.,(955.-o.y)/1700.))*n*.75;}
g*=1.-.20*uMore.y-.30*uMore.z*(1.-.5*f);if(uMore.z>.002)g*=1.+uMore.z*.55*blob(o,562.,200.,230.,120.)*(1.+.5*n1(uT.y*.55,.17));
if(uMore.w>.002)g*=mix(1.,mix(1.12-.55*smoothstep(860.,1050.,o.y),.62,f),uMore.w);
float d=length(o-uTouch.xy);g*=1.+uTouch.z*.45*exp(-d*d/11000.);return g;}
// the lamp of the person: it stands below her, and its light lies on the hems of the scarf
float lamp(vec2 o,vec4 a){if(uMore.y<.002)return 0.;float r=length((o-vec2(562.,1230.))/vec2(430.,330.));return uMore.y*exp(-r*r*1.1)*(.42+1.0*ear(.02+r*.16))*(1.-.75*faceness(o));}\n`;
    // waking: first only an arc of light low in the sky. Her cloak rises out of it, two wings of the curtain grow up from her shoulders, ray by ray from the foot, lean in and close over her as a hood
    const WAKE = `const float FACE[21]=float[21](${by('0.,36.,86.,122.,151.,173.,190.,206.,224.,241.,250.,245.,240.,228.,207.,180.,146.,116.,78.,35.,0.', '0.,12.,78.,120.,147.,168.,192.,206.,222.,225.,224.,214.,200.,182.,155.,130.,124.,118.,96.,50.,0.')});
float inHood(vec2 p){float i=clamp((p.y-160.)/40.,0.,19.999);int k=int(i);float w=mix(FACE[k],FACE[k+1],fract(i));return smoothstep(${by('2.,-26.', '13.,-13.')},abs(p.x-${by('557.', '562.')})-w)*smoothstep(${by('184.,214.', '168.,200.')},p.y)*smoothstep(960.,850.,p.y);}
float along(vec2 p){float a=atan(620.-p.y,p.x-562.);if(a<-1.5708)a+=6.2832;return clamp((a+.80)/4.75,0.,1.);} // 0 where the ribbon leaves the right shoulder, .5 over her head, 1 where it comes down on the left
${by(`uniform sampler2D HEMT;
vec2 hemAt(vec2 p){return textureLod(HEMT,((p-vec2(${X0}.,0.))/${G}.+.5)/vec2(${MW}.,${MH}.),0.).rg*vec2(100.,1.);} // how far the hem of the hood is, and how far along the hem that is: 0 where it leaves her breast, .5 over the brow, 1 where it curls in at her neck
float upper(vec2 p){float c=clamp((562.-p.x)/160.,0.,1.),b=smoothstep(150.,240.,p.x)*smoothstep(450.,370.,p.x),y=970.+82.*c+40.*b;return smoothstep(y,y-110.+48.*c-46.*b,p.y);}
float lower(vec2 ft,float s){float W=uWake.x,t=.17+.22*smoothstep(1330.,880.,ft.y)+.05*abs(ft.x-562.)/800.;return smoothstep(t,t+.20,W-min(s,320.)*.00036);}
// the hem is drawn along its own length, crisp from the first moment; the colour bleeds out of it to both sides; the face has its own time
float hooded(vec2 p,float own){float W=uWake.x;vec2 h=hemAt(p);float q=W-.37-.385*h.y,R=1250.*max(q-.012,0.)*(1.+2.6*max(q,0.)),line=smoothstep(0.,.008,q)*smoothstep(10.,6.,h.x)*mix(smoothstep(.40,.54,W),1.,smoothstep(.04,.24,h.y)),cloth=smoothstep(0.,1.,(R*(.93+.16*own)-h.x)/(14.+.55*R));
float face=max(smoothstep(1.10,.92,length((p-vec2(559.,560.))/vec2(212.,262.))),smoothstep(740.,830.,p.y)*smoothstep(960.,900.,p.y)*smoothstep(12.,-12.,abs(p.x-559.)-(p.x>559.?118.:mix(108.,50.,smoothstep(790.,900.,p.y))))),f=smoothstep(0.,1.,(W-.52-.03*own+.10*smoothstep(805.,900.,p.y)+.13*(blob(p,560.,690.,90.,34.)+blob(p,560.,612.,60.,26.)+blob(p,436.,470.,92.,48.)+blob(p,686.,470.,92.,48.)))/.26);
cloth*=mix(1.,smoothstep(0.,1.,(W-.53)/.22),inHood(p));return max(line,mix(cloth,f,face));}
float formed(vec2 p,vec2 ft,float s,float own){return uWake.x>.9999?1.:mix(lower(ft,s),hooded(p,own),upper(p));}`, `float formed(vec2 p,vec2 ft,float s,float own){float W=uWake.x;if(W>.9999)return 1.;float in_=inHood(p),cl=clamp((562.-p.x)/160.,0.,1.),y0=930.+130.*cl,up=smoothstep(y0,y0-130.-200.*cl,p.y),t=mix(.17+.22*smoothstep(1330.,880.,ft.y)+.05*abs(ft.x-562.)/800.,.375+.40*along(p)+.035*(own-.5),up);
return mix(smoothstep(t,t+mix(.20,.12,up),W-min(s,320.)*mix(.00036,.00010,up)),smoothstep(0.,1.,(W-.47-.05*own+.10*smoothstep(805.,900.,p.y))/.36),in_);}`)}
vec2 woken(vec2 o){float W=uWake.x;if(W>.9999)return vec2(0.);vec2 p=o;float t=uT.x,ins=inHood(o),hood=smoothstep(930.,740.,o.y)*(1.-ins),low=1.-smoothstep(930.,740.,o.y),k=smoothstep(.12,.50,W),y=1168.+44.*pow((o.x-562.)/640.,2.);
p.y=mix(p.y,mix(y+(p.y-y)*.12,p.y,k),low);p.x+=(1.-k)*low*110.*n1(o.x/300.+t*.6,.21);
float u=along(o),C=${by('0.*', '')}hood*(1.-smoothstep(0.,.26,W-.375-.40*u))*mix(1.,smoothstep(150.,270.,abs(o.x-562.)),smoothstep(620.,740.,o.y));vec2 d=o-vec2(562.,600.);p+=C*(normalize(d+1e-3)*(${by('26.+22.', '34.+46.')}*n1(u*5.-t*.9,.61))+vec2(-d.y,d.x)/300.*${by('12.', '46.')});return p-o;}\n`;
    // what stands far behind her turns less than she does
    const FAR = `vec2 far(vec2 p,float z,float w){float h=smoothstep(1010.,760.,p.y);vec3 v=uHead.xyz*h;p.x+=z*sin(v.x);p.y-=z*sin(v.y);vec2 n=vec2(562.,905.),d=p-n;float a=v.z*w,c=cos(a),e=sin(a);return n+vec2(d.x*c-d.y*e,d.x*e+d.y*c);}
const vec4 DISC=vec4(${[...DISC].slice(0, 4).map(x => x.toFixed(4)).join(',')});float swirl(float r){return uSky.x+(uSky.y-1.)*2.6*(1.-min(r,132.)/132.);}
vec2 inDisc(vec2 q){float r=length(q),a=swirl(r),c=cos(a),e=sin(a);q=vec2(q.x*c-q.y*e,q.x*e+q.y*c)*uSky.y;q.y*=DISC.w;c=cos(DISC.z);e=sin(DISC.z);return DISC.xy+vec2(q.x*c-q.y*e,q.x*e+q.y*c);}\n`;

    // ---------- the soft body: all light that is not a ray or a hem. Lids and lips are moved in here, backwards; the star in her eye lies under the lid ----------
    const PV = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${LIPS}${BODY}${WAKE}out vec2 p;out vec2 g;${by('out float low;', '')}void main(){p=vec2(gl_VertexID%${NX},gl_VertexID/${NX})*${GAP}.+vec2(${X0}.,0.);vec4 a=mapA(p),b=mapB(p);float W=uWake.x,f=formed(p,b.xy*1000.,b.z*100.,.5);g=vec2(lit(p,a,b)*uPartB.w,lamp(p,a));${by('low=W>.9999?1.:smoothstep(.45,1.,lower(b.xy*1000.,b.z*100.));', 'if(W<.9999)g.x*=mix(smoothstep(.45,1.,f),f,inHood(p));')}vec2 q=p;if(nearLips(p))q-=${by('skin(p)', 'lips(p)')};gl_Position=place(body(p,a)+(q-p)+woken(p));}`, by(`#version 300 es
precision highp float;${HER}${LIPS}${WAKE}${Kit.GLSL.cubic}uniform sampler2D A,LIDS,SKIN;uniform float px;uniform vec3 paper;in vec2 p,g;in float low;out vec4 o;
// by day the picture has two points per point. UP: lower rim of the dark line of the upper lid, LOW: upper rim of the lower lid, SHUT: lower rim of the closed line
const float UP[26]=float[26](468.0,470.4,471.9,473.0,472.4,469.6,466.9,464.2,461.8,459.9,458.5,457.5,457.0,456.8,457.1,457.9,459.5,461.8,464.8,468.3,472.5,477.4,483.1,489.3,495.0,497.0);const float LOW[26]=float[26](468.0,470.5,472.1,473.1,475.2,478.5,481.1,483.7,486.0,487.9,489.5,490.7,491.6,492.2,492.1,491.8,490.7,489.6,488.8,488.5,488.5,489.2,490.7,493.0,495.2,497.0);const float SHUT[26]=float[26](469.0,472.3,476.6,481.5,486.2,490.6,494.5,497.5,499.8,501.3,502.3,502.9,503.0,503.0,502.6,501.6,500.0,498.3,496.6,494.6,492.8,491.2,491.0,491.2,494.6,497.0);
vec3 lids(float x){float i=clamp((x-362.)/6.,0.,24.999),f=fract(i);int k=int(i),a=max(k-1,0),d=min(k+2,25);vec3 p0=vec3(UP[a],LOW[a],SHUT[a]),p1=vec3(UP[k],LOW[k],SHUT[k]),p2=vec3(UP[k+1],LOW[k+1],SHUT[k+1]),p3=vec3(UP[d],LOW[d],SHUT[d]);return p1+.5*f*(p2-p0+f*(2.*p0-5.*p1+4.*p2-p3+f*(3.*(p1-p2)+p3-p0)));}
vec3 her(vec2 q){vec2 z=vec2(${CW * 2}.,${CH * 2}.),u=(q-vec2(${X0}.,0.)+.5)/vec2(${CW}.,${CH}.);vec3 c=max(px<.49?texCubic(A,u,z).rgb:texture(A,u).rgb,0.);return c*c*4.25;}
vec3 shut(vec2 q){vec2 z=vec2(880.,320.),u=(q-vec2(q.x<559.5?340.:352.,400.)+.5)/vec2(440.,160.);vec3 c=max(px<.49?texCubic(LIDS,u,z).rgb:texture(LIDS,u).rgb,0.);return c*c*4.25;}
// what lies between the lids: the pale lilac of the eye, the iris with its fibres, painted by formula, so that it can move and is as sharp as the screen. d: from the middle of the iris
vec3 ball(vec2 d,float x,float side){vec2 q=d/vec2(30.6,21.2);float r=length(q),a=atan(d.y,d.x),w=(.035+.022*px);
float corner=abs(x-441.)/62.;vec3 white=vec3(.44,.58,.115)*(.92+.65*corner*corner*corner)*(1.+.10*n1(d.x*.33+d.y*.10,.4)+.35*exp(-(r-1.)*9.));
float fib=n1(a*14.+20.,.13+side)*.6+n1(a*31.+70.,.77+side)*.4,ray=(1.+.20*fib*smoothstep(.30,.6,r)*smoothstep(1.02,.86,r));
float v=mix(.70,.86,smoothstep(.45,.75,r))+.55*smoothstep(.74,.97,r)+.30*smoothstep(.42,.0,r);vec3 iris=v*ray*vec3(1.22,1.75,.42);iris*=1.-.16*smoothstep(.2,1.,q.y)*smoothstep(1.,.6,r);return mix(white,iris,smoothstep(1.+w,1.-w,r));}
// the star in her eye: the one thing that is lighter than the paper
float star(vec2 d,float big){d/=big;float x=abs(d.x),y=abs(d.y),w=.42+.5*px/big;float up=4.6*pow(max(0.,1.-y/15.8),2.3)+.15,lo=1.55*pow(max(0.,1.-x/19.5),1.5)+.02,c=0.;
c=smoothstep(w,-w,x-up)*smoothstep(16.2,14.,y);c=max(c,smoothstep(w,-w,abs(d.y-1.)-lo)*smoothstep(20.,13.,x)*.92);c=max(c,smoothstep(w,-w,length(d)-3.9));vec2 k=vec2(x-7.6,d.y+3.2+.38*(x-7.6));c=max(c,.85*smoothstep(w,-w,abs(k.y)-.95*max(0.,1.-abs(k.x)/6.2))*smoothstep(6.,3.,abs(k.x)));return c;}
// how much of this place belongs to the lips, at rest: 1 on them, 0 on the skin
float lipped(vec2 q){float u=abs(q.x-${MX})/75.,y=q.y-parting(q.x),k=max(0.,1.-u*u);float d=y<0.?(-y-3.-24.*pow(k,.9))/9.:(y-3.-36.*pow(k,.75))/24.;return smoothstep(1.,0.,d)*smoothstep(0.,-.05,u-1.10+(.11+.07*uMouth.z)*smoothstep(0.,.1,1.-uMouth.y));}
void main(){vec2 q=p;vec3 h;float inner=0.,gain=g.x,white=0.;if(uWake.x<.9999)gain*=mix(low,hooded(p,.5),upper(p));vec3 deep=vec3(0.);
if(nearLips(p)&&uMouth.x+uMouth.w+abs(uMouth.y-1.)>.002){float x=${MX}+(p.x-${MX})/uMouth.y,u=(x-${MX})/75.,y=parting(x),G=uMouth.x*gap(u),z=lift(u),a=y+z-.26*G,b=y+z+.74*G,s=p.y>y+z+.24*G?1.:-1.;
for(int k=0;k<10;k++){vec2 t=q;t.y=s>0.?max(t.y,parting(t.x)+.01):min(t.y,parting(t.x)-.01);q=p-lips(t);}q.y=s>0.?max(q.y,parting(q.x)+.02):min(q.y,parting(q.x)-.02);
if(G>.3){float w=.6+.40*px,v=clamp((p.y-a)/max(b-a,.5),0.,1.);inner=smoothstep(-w,w,p.y-a)*smoothstep(-w,w,b-p.y)*smoothstep(.3,2.5,G);
float mid=exp(-u*u*1.3),t=smoothstep(.12,1.,v)*mid*smoothstep(6.,22.,G);deep=mix(vec3(1.48,2.12,.50),vec3(.52,.86,.12),.95*t)*(1.+.10*n1(p.x*.42,.3)*smoothstep(6.,16.,G));deep*=.86+.20*exp(-(p.y-a)/4.);}}
h=her(q);
// a mouth that gets narrower leaves skin beside it: that is a picture of her skin without a mouth, so no ray of the cheek has to bend
if(nearLips(p)&&uMouth.y<.998){float on=lipped(q);if(on<.999&&inner<.999){vec2 k=p;for(int i=0;i<6;i++)k=p-vec2(0.,lips(k).y);vec2 z=(k-vec2(419.5,629.5))/vec2(280.,140.);vec3 c;if(all(greaterThan(z,vec2(.01)))&&all(lessThan(z,vec2(.99)))){c=max(texture(SKIN,z).rgb,0.);c*=c*4.25;}else c=her(k);h=mix(c,h,on);}}
if(p.y>404.&&p.y<548.&&abs(abs(p.x-559.25)-119.)<92.){float e=p.x<559.25?0.:1.,c=e<.5?uEyes.x:uEyes.y,x=e<.5?p.x:1118.5-p.x,in_=smoothstep(362.,384.,x)*smoothstep(512.,503.,x);vec3 L=lids(x);vec2 look=uEyes.zw;
float up=L.x+in_*(1.-c)*(2.6*max(-look.y,0.)-1.6*max(look.y,0.)),l=mix(up,L.z,c);
if(p.y<l){float d=l-p.y,far=l-(L.x-40.),k=d<9.?d:9.+(d-9.)*31./max(far-9.,1.);vec2 a=vec2(p.x,p.y>L.x-40.?L.x-k:p.y),b=vec2(p.x,p.y>L.x-40.?L.z-(d<9.?d:9.+(d-9.)*(L.z-L.x+31.)/max(far-9.,1.)):p.y);h=mix(her(a),shut(b),smoothstep(.15,.92,c));}
else h=mix(her(vec2(p.x,mix(p.y,max(p.y,L.y+2.),in_))),shut(vec2(p.x,p.y>L.z+30.?p.y:L.z+1.2+(p.y-l)*28.8/(L.z+30.-l))),smoothstep(.40,.92,c)); // under the lid there is only skin: neither the empty eye nor the line of the closed lid, which comes down with the lid
float own=smoothstep(355.,362.,x)*smoothstep(404.,410.,p.y);if(own<1.)h=mix(her(p),h,own); // the lids end before the hem of the hood
float open=L.y-l,w=.35+.5*px,eye=smoothstep(-2.*w,0.,p.y-l)*smoothstep(-w,w,L.y-p.y)*smoothstep(382.,386.,x)*smoothstep(505.,502.,x)*smoothstep(-.3,.6,open);
if(eye>.001){vec2 m=vec2(e<.5?443.:675.7,471.6)+vec2(17.,-6.)*look;float d=p.y-l;vec3 z=ball(p-m,x,e*.31);z+=vec3(1.18,1.78,.55)*exp(-pow(max(d,0.)/6.6,1.6))+vec3(.42,.70,.16)*exp(-pow(max(L.y-p.y,0.)/1.7,2.));const vec3 most=vec3(2.05,2.95,.84);z=most*(1.-exp(-z/most*(1.12+2.*uMore.w)));h=mix(h,z,eye);
float big=clamp(px*.42,1.,2.6);white=star(p-m-vec2(0.,5.6),big)*eye*uSky.z*(.15+.85*uPartA.y)*mix(1.,.34,smoothstep(3.,7.,px))*smoothstep(7.,20.,open);}}
h=mix(h,deep,inner);h=warm(h,g.y);vec3 T=exp(-h*gain);o=vec4(mix(T,1./paper,white),1.);}
`, `#version 300 es
precision highp float;${HER}${LIPS}${Kit.GLSL.cubic}uniform sampler2D A,LIDS;uniform float px;in vec2 p,g;out vec4 o;
const float UP[26]=float[26](463.3,465.1,465.6,465.6,464.4,462.2,459.8,457.3,454.9,452.8,451.2,450.1,449.8,449.5,449.8,450.8,452.1,454.1,456.6,459.6,463.4,467.8,473.1,479.2,487.1,494.7);const float LOW[26]=float[26](466.3,468.1,468.1,468.1,471.8,476.8,479.6,482.1,484.2,486.,487.5,488.7,489.5,489.9,489.9,489.8,489.4,488.8,488.3,488.,488.1,488.9,490.4,492.6,493.8,495.6);const float SHUT[26]=float[26](466.9,471.9,476.4,480.4,484.3,487.8,490.8,493.4,495.6,497.4,498.6,499.6,500.1,500.3,500.1,499.8,499.2,498.2,497.1,495.9,494.5,493.2,492.5,492.4,493.1,494.3);
vec3 lids(float x){float i=clamp((x-362.)/6.,0.,24.999),f=fract(i);int k=int(i);f=f*f*(3.-2.*f)*.5+f*.5;return mix(vec3(UP[k],LOW[k],SHUT[k]),vec3(UP[k+1],LOW[k+1],SHUT[k+1]),f);}
vec3 her(vec2 q){vec2 z=vec2(${CW}.,${CH}.),u=(q-vec2(${X0}.,0.)+.5)/z;vec3 c=max(px<.99?texCubic(A,u,z).rgb:texture(A,u).rgb,0.);return c*c*4.25;}
vec3 shut(vec2 q){vec2 z=vec2(440.,160.),u=(q-vec2(q.x<562.?340.:352.,400.)+.5)/z;vec3 c=max(px<.99?texCubic(LIDS,u,z).rgb:texture(LIDS,u).rgb,0.);return c*c*4.25;}
vec3 star(vec2 d,float c){float r=length(d)+1e-3,x=abs(d.x),y=abs(d.y),more=px*px*.10,w=1.-.75*c;d.y/=mix(1.,.45,c);y/=w;
float glow=.33*exp(-(r-11.3)/5.2)*smoothstep(46.,24.,r),core=4.2*exp(-pow(r/4.7,2.6));vec2 l=vec2(x,y),a=.95*exp(-max(l-12.,0.)/4.)+.27*exp(-max(l-12.,0.)/13.),s2=mix(vec2(1.05),vec2(.55),smoothstep(12.,40.,l));a*=smoothstep(4.,11.,l)*smoothstep(48.,36.,l);vec2 v=s2*s2+more;
float ray=a.x*sqrt(s2.x*s2.x/v.x)*exp(-d.y*d.y/(2.*v.x))+a.y*sqrt(s2.y*s2.y/v.y)*exp(-d.x*d.x/(2.*v.y));return glow*vec3(.63,.86,1.46)+core*vec3(.95,1.,1.03)+ray*vec3(.68,.89,1.36);}
void main(){vec2 q=p;vec3 h;float inner=0.,gain=g.x;vec3 deep=vec3(0.);
if(nearLips(p)&&uMouth.x+uMouth.w+abs(uMouth.y-1.)>.002){float x=563.5+(p.x-563.5)/uMouth.y,u=(x-563.5)/75.,y=parting(x),G=uMouth.x*gap(u),z=lift(u),a=y+z-.26*G,b=y+z+.74*G,s=p.y>y+z+.24*G?1.:-1.;
for(int k=0;k<10;k++){vec2 t=q;t.y=s>0.?max(t.y,parting(t.x)+.01):min(t.y,parting(t.x)-.01);q=p-lips(t);}q.y=s>0.?max(q.y,parting(q.x)+.02):min(q.y,parting(q.x)-.02);
if(G>.3){float w=.9+.35*px,v=clamp((p.y-a)/max(b-a,.5),0.,1.);inner=smoothstep(-w,w,p.y-a)*smoothstep(-w,w,b-p.y)*smoothstep(.3,2.5,G);
float mid=exp(-u*u*3.2),air=uVoice.y*uVoice.x;float r=b-p.y;deep=vec3(.016,.011,.055)+air*mid*v*v*v*vec3(.10,.065,.26)+(.30+.45*air)*mid*(.55*exp(-r*r/(3.+px*px))+.20*exp(-r/6.))*vec3(.80,.60,1.60)*smoothstep(1.,5.,G);}}
h=her(q);
if(p.y>404.&&p.y<548.&&abs(abs(p.x-562.5)-119.)<92.){float e=p.x<562.5?0.:1.,c=e<.5?uEyes.x:uEyes.y,x=e<.5?p.x:1125.-p.x,in_=smoothstep(362.,374.,x)*smoothstep(512.,504.,x);vec3 L=lids(x);vec2 look=uEyes.zw;float up=L.x-in_*2.2*max(look.y,0.)*(1.-c),l=mix(up,L.z,c),T=L.x-36.;
if(c>.002||look.y>.01){if(p.y<l){float v=clamp((p.y-T)/(l-T),0.,1.);vec2 a=vec2(p.x,p.y>T?T+v*(L.x-T):p.y),b=vec2(p.x,p.y>T?T+v*(L.z-T):p.y);h=mix(her(a),shut(b),c);}else{float d=p.y-l;vec3 a=her(p),b=shut(vec2(p.x,L.z+d));a=max(a,her(vec2(p.x,L.x+d))*exp(-d*d/9.)*in_);h=mix(a,b,c*c);}}
vec2 m=vec2(e<.5?445.8:679.2,479.2)+vec2(10.5,-4.6)*look;vec2 d=p-m;float on=uSky.z;if(on>.001){float k=smoothstep(0.,.30,c),seen=mix(1.,smoothstep(-1.2-.4*px,1.8+.4*px,p.y-l),k);float big=max(1.,px*.115);vec3 z=star(d/big,c)*seen*(1.-smoothstep(.80,1.,c));float glint=smoothstep(.55,1.,c);vec2 y=vec2(d.x,p.y-L.z-.5);z+=glint*.55*exp(-abs(y.x)/7.-y.y*y.y/(1.6+px))*vec3(.85,.95,1.2);h+=z*on*(.25+.75*uPartA.y);gain=mix(gain,1.,clamp(dot(z,vec3(.2)),0.,1.));}}
h=mix(h,deep,inner);h=warm(h,g.y);o=vec4(1.-exp(-(uDusk*h)*gain),0.);}`), 'body');

    // ---------- hems and rays ----------
    const TOP = 3.2, PL = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${LIPS}${BODY}${WAKE}layout(location=0)in vec2 a_;layout(location=1)in vec4 amp;layout(location=2)in vec4 hue;layout(location=3)in vec2 ft;layout(location=4)in float up;layout(location=5)in vec2 rnd;layout(location=6)in vec2 dir;out float d;out vec4 A;out vec3 h;
vec2 home(vec2 p){return p*2047.96875+vec2(${X0}.,0.);}
void main(){vec2 p=home(a_),f=home(ft),t=normalize(dir+1e-5);vec4 a=mapA(p),b=vec4(f/1000.,up*20.4797,0.);float ray=1.-hue.w;
float w=1.;if(uWake.x<.9999){w=formed(p,f,b.z*100.,rnd.x);w*=${by('1.+.10*(1.-smoothstep(.75,1.,uWake.x))+.5*w*(1.-w)', '1.+.8*(1.-smoothstep(.75,1.,uWake.x))+1.2*w*(1.-w)')};}
vec2 q=body(p,a)+woken(p),q2=body(p+t*2.,mapA(p+t*2.))+woken(p+t*2.);t=q2-q;float L=length(t);t/=L+1e-5;if(uWake.x<.9999)w*=min(1.2,L*.55+.05)*min(1.,pow(2.8/max(L,.1),2.2));vec2 n=vec2(t.y,-t.x);
float g=lit(p,a,b)*w;if(ray>.5){float s=b.z*100.;g*=exp(uT.z*(1.-.75*faceness(p))*(.34*n1(uT.y*(.16+.14*rnd.x)+rnd.y*61.,rnd.x)*smoothstep(-20.,120.,s)));}
A=amp*amp*${TOP}*g${by('*(1.+hue.w*1.6*uMore.w)', '')};float side=(gl_VertexID&1)==1?1.:-1.,R=(side>0.?A.z:A.w)>.004?9.:4.4;R+=1./uTo.z;d=side*R;h=hue.rgb*2.55*3.2;h=uDusk*warm(h,lamp(p,a)*(1.+.5*hue.w));gl_Position=place(q+n*d);}`, `#version 300 es
precision highp float;in float d;in vec4 A;in vec3 h;uniform vec4 S;out vec4 o;
void main(){float x=abs(d),e=A.x*S.y*exp(-d*d*S.x)+A.y*S.w*exp(-d*d*S.z);float side=clamp(.5+d,0.,1.);e+=mix(A.w,A.z,side)*exp(-x/3.2)*clamp(1.-(x-5.)/4.,0.,1.);o=${by('vec4(exp(-e*h),1.)', 'vec4(1.-exp(-e*h),0.)')};}`, 'rays');

    // ---------- galaxy, stars, threads between them ----------
    const PG = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${FAR}${by(LIPS + BODY + WAKE + 'out vec2 at;', '')}out vec2 q;void main(){vec2 u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=u*132.*1.05;vec2 r=q*uSky.y;r.y*=DISC.w;float c=cos(DISC.z),e=sin(DISC.z);vec2 p=far(DISC.xy+vec2(r.x*c-r.y*e,r.x*e+r.y*c),14.,.7);${by('at=p+DISC.xy-body(DISC.xy,mapA(DISC.xy));', '')}gl_Position=place(p);}`, `#version 300 es
precision highp float;${HER}${by(LIPS + BODY + WAKE + 'in vec2 at;', '')}uniform sampler2D A;uniform float light;in vec2 q;out vec4 o;void main(){float r=length(q);if(r>131.)discard;float a=-(uSky.x+(uSky.y-1.)*2.6*(1.-r/132.)),c=cos(a),e=sin(a);vec2 u=vec2(q.x*c-q.y*e,q.x*e+q.y*c)/264.+.5;vec3 h=texture(A,u).rgb;h=h*h*4.25;h*=light*(1.+.9*uMore.w)*(1.+uMore.z*(.55+.5*smoothstep(20.,90.,r)));${by('h*=mix(1.,smoothstep(0.,.6,inHood(at)),smoothstep(.5,.75,uWake.x));', '')}o=${by('vec4(exp(-h),1.)', 'vec4(1.-exp(-(uDusk*h)),0.)')};}`, 'galaxy');
    const PS = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${FAR}${by(LIPS + BODY + WAKE, '')}layout(location=0)in vec4 a;layout(location=1)in vec4 b;layout(location=2)in vec2 c;uniform vec4 away[${NW}];uniform vec3 light;uniform float px;out vec2 q;out vec3 h;${by('out float four,pq;', '')}
void main(){vec2 p=a.xy;float m=a.z,s=a.w,z=-26.,w=.12;if(b.w<.5)m*=light.y;else if(b.w<1.5){z=14.;w=.7;m*=light.x*(1.+.5*uMore.z);if(c.y>-.5){vec4 v=away[int(c.y)];p=v.xy;m*=1.+v.z*v.w;s*=1.+.22*v.z;}else p=inDisc(p);}else{m*=light.z;p.y+=uSky.w;}
float t=uT.y*.23+c.x*97.,k=n1(t,c.x);m*=1.+.18*n1(t*2.3,.7)+2.2*pow(max(k,0.),7.)*step(.2,c.x);${by('if(b.w<.5){vec2 o=p;p=body(o,mapA(o));if(uWake.x<.9999)m*=hooded(o,.5);}else ', '')}p=far(p,z,w);${by('if(b.w>.5&&c.y<-.5)m*=mix(1.,smoothstep(0.,.5,inHood(2.*p-body(p,mapA(p)))),smoothstep(.5,.75,uWake.x));/* the galaxy stays inside the hood */', '')}float v=s*s+max(0.,(.5*px)*(.5*px)-.2)+.08;m*=s*s/v;float R=3.4*sqrt(v)+.7*px;vec2 u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=u*R/sqrt(2.*v);h=uDusk*b.rgb*m;if(m<.004)R=0.;${by('four=step(1.45,a.w)*step(1.,a.z)*smoothstep(1.6,.9,px);pq=.35*px/sqrt(v);', '')}gl_Position=place(p+u*R);}`, `#version 300 es
precision highp float;in vec2 q;in vec3 h;${by('in float four,pq;', '')}out vec4 o;void main(){${by('float r=dot(q,q);/* a drop of ink with a firm edge, the largest have four points */float a=exp(-r*r*mix(.55,1.6,four));vec2 k=abs(q);if(four>.01)a=max(a,four*(smoothstep(.20+pq,.0,k.x-.16*(1.-k.y/2.1))*smoothstep(2.1,1.2,k.y)+smoothstep(.20+pq,.0,k.y-.16*(1.-k.x/2.1))*smoothstep(2.1,1.2,k.x)));o=vec4(exp(-h*min(a,1.)),1.);', 'o=vec4(1.-exp(-h*exp(-dot(q,q))),0.);')}}`, 'stars');
    const NT = 14, PT = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${FAR}uniform vec4 seg[${NT}],how[${NT}];uniform float px;out vec2 q;out vec4 k;void main(){vec4 s=seg[gl_InstanceID];k=how[gl_InstanceID];vec2 a=far(s.xy,14.,.7),b=far(s.zw,14.,.7),t=b-a;float l=length(t)+1e-3;t/=l;vec2 u=vec2(gl_VertexID&1,gl_VertexID>>1);float w=5.+1.5*px;q=vec2(u.x,(u.y*2.-1.)*w);if(k.x+k.y<.004)w=0.;gl_Position=place(mix(a,b,u.x)+vec2(-t.y,t.x)*(u.y*2.-1.)*w);}`, `#version 300 es
precision highp float;${HER}uniform float px;in vec2 q;in vec4 k;out vec4 o;void main(){float v=k.z*k.z+.09*px*px,a=k.w>.5?mix(k.x,k.y,q.x*q.x*q.x):mix(k.x,k.y,q.x)*(.45+.55*pow(abs(q.x*2.-1.),2.));${by('o=vec4(exp(-vec3(1.35,1.65,.42)*a*k.z/sqrt(v)*exp(-q.y*q.y/(2.*v))),1.);', 'o=vec4(1.-exp(-(uDusk*vec3(.78,.88,1.35))*a*(k.z/sqrt(v)*exp(-q.y*q.y/(2.*v))+.10*exp(-abs(q.y)/1.6))),0.);')}}`, 'threads');

    // ---------- the wild aurora: an arc of light while she sleeps, a storm of rays when she wakes. A hem that folds, and rays that stand on it ----------
    const SEG = 260, PA = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}uniform vec4 arc;out vec3 q;out vec4 k;// arc: row, light of the arc, storm 0..1, light of the storm
vec3 hem(float s,float L){float t=uT.y*1.25,K=arc.z,a=4.1*s+.55*t+L*2.3;return vec3(562.+660.*s+K*(${by('46.', '150.')}*sin(a)+${by('26.', '85.')}*n1(s*2.7+t*.33+L*9.,.3)),arc.x+46.*s*s-L*(6.+70.*K)+5.*n1(s*2.2-t*.16,.7)+K*(52.*n1(s*2.3+t*.4+L*5.,.5)-46.*cos(a)),0.);}
float full(float s){return smoothstep(0.,1.,arc.z*1.35-.30*abs(s)-.10*n1(s*4.,.9));}
void main(){float L=float(gl_InstanceID),s=float(gl_VertexID>>1)/${SEG}.*2.-1.,u=float(gl_VertexID&1),t=uT.y*1.25,K=arc.z;vec3 p=hem(s,L),d=(hem(s+.004,L)-hem(s-.004,L))/.008;
float r=full(s),wide=abs(d.x*(1.+.10*u*r)+(p.x-562.)*.10*u*(full(s+.004)-full(s-.004))/.008),H=mix(30.+16.*n1(s*3.7-t*.2,.45),470.+240.*n1(s*3.1-t*.45+L*3.,.55)+130.*n1(s*9.+t*.6,.15),r),below=${by('12.+r*230.', '12.')};q=vec3(s,${by('mix(-below,H,u)', 'mix(-below/H,1.,u)')},H);
float end=pow(max(0.,1.-s*s),1.3);k=vec4(end*clamp(700./(abs(d.x)+190.),.35,2.4)*(.35+.65*min(1.,d.x*d.x/9e4)),r,L,smoothstep(max(70.,90./uTo.z),max(320.,min(250./uTo.z,600.)),wide));gl_Position=place(vec2(p.x+(p.x-562.)*.10*u*r,p.y-q.y${by('', '*H')}));}`, `#version 300 es
precision highp float;${HER}uniform vec4 arc;uniform float px;in vec3 q;in vec4 k;out vec4 o;
void main(){float s=q.x,${by('y=q.y,H=q.z,v=y/H,t=uT.y*1.25', 'v=q.y,H=q.z,t=uT.y*1.25,y=v*H')},e_=fwidth(s),f=n1(s*62.+t*.22+k.z*40.,.21)*smoothstep(.8,.3,e_*62.),g=n1(s*170.-t*.3,.63)*smoothstep(.8,.3,e_*170.),c=n1(s*420.,.37)*smoothstep(.8,.3,e_*420.),${by('ray=1.25*pow(max(0.,.50+.42*f+.58*g+.55*c),1.5),tall=.13+.34*max(0.,.42+.6*f+.45*g+.2*c)', 'ray=max(0.,.62+.55*f+.42*g+.25*c),tall=.16+.30*max(0.,.5+.6*f+.3*g)')};
float soft=y<0.?${by('mix(exp(y/3.2),.75*exp(y/(8.+66.*max(0.,.35+.7*n1(s*95.+7.,.52)*smoothstep(.8,.3,e_*95.)+.4*c))),k.y)', 'exp(y/3.2)')}:1.,w=1.1+.5*px,line=exp(-y*y/(2.*w*w))*1.1/w+.22*exp(-abs(y)/7.),body=k.w*soft*exp(-max(v,0.)/tall)*smoothstep(1.,.72,v);
float pos=1.5*n1(t*.085,.11),run=1.+.9*exp(-pow((s-pos)/.17,2.));float e=arc.y*(line*.95+body*mix(.30,0.,k.y))*run*(.80+.25*f)*${by('1.', 'smoothstep(-12.,-6.,y)')}+arc.w*${by('1.', 'smoothstep(-12.,-6.,y)')}*(line*.75+body*ray*ray*1.05)*k.y;
${by('vec3 h=mix(vec3(1.25,.42,.22),vec3(1.0,1.42,.22),smoothstep(.0,.34,v+.05*f));h=mix(h,vec3(1.5,1.15,.35),.6*line/(1.+line));o=vec4(exp(-h*e*k.x*(1.-.45*k.z)),1.);', 'vec3 h=mix(vec3(.36,1.28,1.12),vec3(.92,.66,1.45),smoothstep(.02,.42,v+.05*f));h=mix(h,vec3(1.),.35*line/(1.+line));o=vec4(1.-exp(-(uDusk*h)*e*k.x*(1.-.45*k.z)),0.);')}}`, 'aurora');

    // by day every stroke multiplies what is left of the paper's light. That needs a sheet of her own: the page hands her an empty, transparent layer, and nothing times something is nothing
    const sheets = new Map(), sheet = (w, h) => { const k = w * 65536 + h; let t = sheets.get(k); if (!t) { if (sheets.size > 5) { const f = sheets.keys().next().value; Kit.drop(gl, sheets.get(f)); sheets.delete(f); } t = Kit.target(gl, w, h, { as: deep ? 'rgba16f' : 'rgba8', smooth: false }); sheets.set(k, t); } return t; };
    const PI = day && make(Kit.FULL, `#version 300 es
precision highp float;uniform sampler2D A;uniform vec3 paper;out vec4 o;void main(){vec3 T=texelFetch(A,ivec2(gl_FragCoord.xy),0).rgb;float m=min(1.,min(T.r,min(T.g,T.b)));if(m>.9995&&max(T.r,max(T.g,T.b))<1.0005)discard;o=vec4(paper*(T-m),1.-m);}`, 'ink');

    await ready();

    // ---------- her state ----------
    const past = Kit.texture(gl, { w: 64, h: 2, as: 'r8', data: new Uint8Array(128) }), pastB = new Uint8Array(128), U = new Float32Array(4 * 16), DUSK = [1.02, .02, .02, 0, .96, 0, -.02, .02, .86], ubo = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferData(gl.UNIFORM_BUFFER, U.byteLength, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    const log = new Float64Array(256 * 3), DEG = Math.PI / 180, put = (i, a, b, c, d) => { U[i * 4] = a; U[i * 4 + 1] = b; U[i * 4 + 2] = c; U[i * 4 + 3] = d; }; let any = random(39);
    const Z = {}; function reset() { any = random(39); Object.assign(Z, { head: 255, voice: 0, person: 0, beat: 0, t: 0, wind: 20, light: 40, still: 1, breath: .3, odd: .9, long: 5.2, from: -.7, high: .8, low: -.7, turn: .4, rest: .92, yaw: 0, pitch: 0, roll: 0, fresh: true, dir: 1, front: -400, frontOn: 0, next: 3, tx: 0, ty: 0, ton: 0, spin: 0, leave: 0, thinks: 0, shoot: 2, sx: 0, sy: 0, vx: 0, vy: 0, st: 9 }); log.fill(0); for (let i = 0; i < 256; i++) log[i * 3] = -100 + i * .01; remember(); }

    // how loud it was a moment ago, seen from now: her own record at the times of the pictures, so that the light runs evenly and not in steps
    function remember() {
      for (let i = 0, k = Z.head; i < 64; i++) { const t = Z.t - i * .025; let a = (k - 1) & 255; while (log[a * 3] > t && a !== Z.head) { k = a; a = (a - 1) & 255; } const ta = log[a * 3], tb = log[k * 3], f = tb > ta ? clamp((t - ta) / (tb - ta)) : 1; pastB[i] = clamp(mix(log[a * 3 + 1], log[k * 3 + 1], f)) * 255; pastB[64 + i] = clamp(mix(log[a * 3 + 2], log[k * 3 + 2], f)) * 255; }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, past.t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 2, gl.RED, gl.UNSIGNED_BYTE, pastB); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    }
    function tell(s) {
      const p = s.parts, m = s.mouth, e = s.eyes, W = s.wake, hear = s.hear.on, bare = s.bare ? 0 : 1; if (W <= 0) Z.dir = 1; else if (W >= 1) Z.dir = -1;
      const br = (Z.breath < Z.turn ? mix(Z.from, Z.high, smooth(0, Z.turn, Z.breath)) : mix(Z.high, Z.low, smooth(Z.turn, Z.rest, Z.breath))) * (1 - .55 * s.voice.on) * bare;
      put(0, Z.wind, Z.light, bare * Z.still, br); put(1, s.head.yaw * DEG, s.head.pitch * DEG, s.head.roll * DEG, by(.012, .03) * hear * bare); put(2, Z.yaw, Z.pitch, Z.roll, 0); put(3, W, Z.dir, Z.front, Z.frontOn * bare);
      put(4, (clamp((m.open - .03) / .97) ** .64 * (46 - 6 * m.round - 10 * m.wide) + 9 * m.round * smooth(0, .12, m.open)) * (1 - m.press), 1 - by(.13, 0) * clamp(m.open) * (1 - m.wide) * (1 - m.round) + .17 * m.wide * (1 - m.round) - by(.28, .35) * m.round - .03 * m.press, m.round, m.press); put(5, s.voice.on, Z.voice, Z.beat, 0); put(6, e.left, e.right, e.x, e.y); put(7, s.brow, hear, s.think, Z.small || 0);
      put(8, p.mind, p.eyes, p.voice, p.tone); put(9, p.hear, p.draw, (p.mind + p.eyes + p.voice + p.tone + p.hear + p.draw) / 6, 1); put(12, Z.spin, 1 + .24 * Z.thinks, smooth(.86, 1, W) * (1 + .5 * smooth(.86, .95, W) * smooth(1, .95, W)), 0); put(10, s.col.you[0], s.col.you[1], s.col.you[2], 0); put(11, Z.tx, Z.ty, Z.ton * bare, 0);
      const k = s.light.dusk || 0; for (let i = 0; i < 9; i++) U[52 + (i / 3 | 0) * 4 + i % 3] = mix(i % 4 ? 0 : 1, DUSK[i], k);
    }
    // single stars leave the galaxy, wander through the dark of the hood, stand still, and threads of light join them. And now and then one falls
    const NODES = day ? [[452, 352], [424, 330], [478, 378], [510, 356], [446, 394], [668, 350], [694, 326], [640, 376], [606, 358], [622, 399], [531, 378], [552, 392], [576, 385], [594, 407], [566, 420], [402, 370]] : [[434, 298], [460, 262], [418, 341], [455, 368], [404, 382], [678, 286], [653, 252], [696, 332], [660, 352], [684, 384], [518, 240], [545, 211], [583, 219], [612, 238], [571, 244], [488, 386]], LINKS = [[1, 0], [0, 2], [2, 3], [2, 4], [6, 5], [5, 7], [7, 8], [8, 9], [10, 11], [11, 12], [12, 13], [12, 14]];
    const wand = new Float32Array(NW * 4), seg = new Float32Array(NT * 4), how = new Float32Array(NT * 4);
    function wander(s) {
      const reach = 1 + .24 * Z.thinks, [cx, cy, an, nr] = DISC, ca = Math.cos(an), sa = Math.sin(an); for (let i = 0; i < away.length; i++) { const [x0, y0, , r] = away[i], R = Math.hypot(x0, y0), a = Z.spin + (reach - 1) * 2.6 * (1 - R / 132), c = Math.cos(a), e = Math.sin(a), u = (x0 * c - y0 * e) * reach, v = (x0 * e + y0 * c) * reach * nr, hx = cx + u * ca - v * sa, hy = cy + u * sa + v * ca, k = smooth(.45 * r, .55 + .45 * r, Z.leave), [nx, ny] = NODES[i], b = Math.sin(k * Math.PI), dx = nx - hx, dy = ny - hy, sw = (i & 1 ? .32 : -.32) * b;
        wand[i * 4] = mix(hx, nx + 2.2 * noise(Z.light * .21, i * 3 + 1), k) - dy * sw; wand[i * 4 + 1] = mix(hy, ny + 2.2 * noise(Z.light * .19, i * 3 + 2), k) + dx * sw; wand[i * 4 + 2] = k; wand[i * 4 + 3] = clamp(1.5 / (away[i][2] + .3), .6, 3); }
      for (let i = 0; i < LINKS.length; i++) { const [a, b] = LINKS[i], f = i < 4 ? 0 : i < 8 ? 1 : 2, w = .5 + .5 * noise(Z.light * .42 + f * 11, 71 + f), on = smooth(.86, 1, Z.leave) * smooth(.25, .6, w) * by(1.05, .62); seg.set([wand[a * 4], wand[a * 4 + 1], wand[b * 4], wand[b * 4 + 1]], i * 4); how.set([on, on, by(.72, .55), 0], i * 4); }
      const asleep = s.wake < .03, may = (s.think > .6 || asleep) && !s.calm; Z.st += s.dt; if (may) Z.shoot -= s.dt; if (Z.shoot < 0 && may) { Z.st = 0; const side = any() < .5 ? -1 : 1; if (asleep) { Z.shoot = 9 + 9 * any(); Z.sx = 562 + side * (100 + 300 * any()); Z.sy = 260 + 260 * any(); Z.vx = -side * (300 + 140 * any()); Z.vy = 150 + 80 * any(); } else { Z.shoot = 2.2 + 2.6 * any(); Z.sx = 562 + side * (60 + 50 * any()); Z.sy = 205 + 25 * any(); Z.vx = side * (90 + 60 * any()) * (any() < .4 ? -1.4 : 1); Z.vy = 230 + 60 * any(); } }
      const t = Z.st / .62, l = t < 1 ? 1 : 0, o = LINKS.length, e = Z.st, tail = Math.max(0, e - .20); seg.set([Z.sx + Z.vx * tail, Z.sy + Z.vy * tail, Z.sx + Z.vx * e, Z.sy + Z.vy * e], o * 4); how.set([0, l * 1.5 * smooth(0, .12, t) * smooth(1, .45, t), .8, 1], o * 4); how.set([0, 0, 1, 0], (o + 1) * 4);
    }
    function step(s) {
      const dt = s.dt, hear = s.hear.on, slow = s.calm ? .12 : 1; Z.t += dt; Z.wind += dt * slow * (1 - .6 * hear) * (1 + .15 * s.think); Z.light += dt * (s.calm ? .35 : 1) * (1 - .45 * hear); Z.still += ((s.calm ? .35 : 1 - .5 * hear) - Z.still) * (1 - Math.exp(-dt * 2));
      Z.breath += dt / Z.long; while (Z.breath >= 1) { Z.breath -= 1; const a = any(), b = any(), c = any(); Z.from = Z.low; Z.long = 3.6 + 5.6 * (Z.odd = Math.abs(Z.odd - .28 - .5 * a)); Z.high = .1 + .9 * b; Z.low = -.35 - .65 * c; Z.turn = .30 + .16 * any(); Z.rest = .72 + .25 * any(); } // no breath is like the one before
      Z.next -= dt * slow; if (Z.next < 0 && Z.front < -300 || Z.front > 1000) { if (Z.front > 1000) { Z.front = -400; Z.next = 5 + 8 * any(); } else { Z.front = -160; Z.power = .18 + .22 * any(); } } if (Z.front > -300) { Z.front += dt * 150; Z.frontOn = Z.power * smooth(-160, 60, Z.front) * (1 - hear); } else Z.frontOn = 0; // now and then a front of light runs from her throat out through the whole curtain
      const k = Z.fresh ? 1 : 1 - Math.exp(-dt / .45), soon = 1 - Math.exp(-dt / .028); Z.fresh = false; Z.yaw += (s.head.yaw * DEG - Z.yaw) * k; Z.pitch += (s.head.pitch * DEG - Z.pitch) * k; Z.roll += (s.head.roll * DEG - Z.roll) * k; Z.beat += (s.voice.beat - Z.beat) * (1 - Math.exp(-dt * 22));
      Z.voice += (s.voice.loud * s.voice.on - Z.voice) * soon; Z.person += (s.hear.loud * hear - Z.person) * soon; Z.head = (Z.head + 1) & 255; log[Z.head * 3] = Z.t; log[Z.head * 3 + 1] = Z.voice; log[Z.head * 3 + 2] = Z.person;
      Z.thinks += (s.think - Z.thinks) * (1 - Math.exp(-dt * 1.6)); Z.spin -= dt * (s.calm ? .3 : 1) * (.010 + .34 * Z.thinks); Z.leave += ((s.think > .5 ? 1 : 0) - Z.leave > 0 ? dt / 1.9 : -dt / 1.1); Z.leave = clamp(Z.leave); wander(s);
      const q = s.touch, u = 1 - Math.exp(-dt * 6); if (q.on > .02) { if (Z.ton < .02) { Z.tx = q.x; Z.ty = q.y; } Z.tx += (q.x - Z.tx) * u; Z.ty += (q.y - Z.ty) * u; } Z.ton += (q.on - Z.ton) * u; if (Z.ton < 1e-3) Z.ton = 0;
      tell(s); remember();
    }

    // ---------- draw ----------
    const thin = px => Math.max(0, (.5 * px) ** 2 - .25), wide = (q, more) => { const e = q * q + more; return [1 / (2 * e), Math.sqrt(q * q / e)]; };
    function draw(s, v) {
      if (Z.fresh) tell(s); const own = day && sheet(v.W, v.H); if (own) { gl.bindFramebuffer(gl.FRAMEBUFFER, own.f); gl.viewport(0, 0, v.W, v.H); gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT); } const k = v.to[2], px = 1 / k, more = thin(px), d = s.detail || 0; U[31] = smooth(3.5, 12, px); gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, U); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);
      gl.enable(gl.BLEND); if (day) gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE); else gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE); // light over light: never brighter than white, and exactly the sum of the densities. By day pigment over pigment: what is there already is multiplied by what is left of the light
      const use = P => { gl.useProgram(P.p); Kit.place(gl, P.u, v); gl.uniform3f(P.u.uTo, v.to[0] + .5 * k, v.to[1] + .5 * k, k); if (P.u.PAST) Kit.bind(gl, P.u, 'PAST', 5, past); if (P.u.MAPA) Kit.bind(gl, P.u, 'MAPA', 6, mapA); if (P.u.MAPB) Kit.bind(gl, P.u, 'MAPB', 7, mapB); if (P.u.HEMT) Kit.bind(gl, P.u, 'HEMT', 8, hemT); if (P.u.px) gl.uniform1f(P.u.px, px); };
      const W = s.wake, all = !s.only, sleep = 1 - smooth(.10, .55, W), mind = .22 + .78 * s.parts.mind, bright = smooth(.70, .90, W);
      if (all) {
        gl.bindVertexArray(empty); if (W < .9) { const low = (v.H - v.to[1]) * px, row = Math.min(1168, low - 95); use(PA); gl.uniform4f(PA.u.arc, row, (.40 + .05 * U[3] + .9 * smooth(0, .12, W)) * by(smooth(.44, .24, W), smooth(.62, .30, W)), smooth(.05, .42, W), by(.85 * smooth(.62, .42, W), .95 * smooth(.88, .50, W)) * smooth(.04, .20, W)); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, SEG * 2 + 2, d > 1 ? 1 : 2); }
        const disc = (by(.42, .13) * sleep + bright) * mind; if (disc > .004) { use(PG); Kit.bind(gl, PG.u, 'A', 0, discT); gl.uniform1f(PG.u.light, disc); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
        use(PS); gl.uniform4fv(PS.u.away, wand); gl.uniform3f(PS.u.light, (by(.55, .22) * sleep + smooth(.72, .92, W)) * mind, Math.max(sleep * by(0, .8), smooth(.6, .85, W)) * (.4 + .6 * s.parts.mind), sleep); gl.bindVertexArray(vs_); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, W < .6 ? NS + MORE : NS);
        if (Z.leave > .5 || Z.st < .7) { gl.bindVertexArray(empty); use(PT); gl.uniform4fv(PT.u.seg, seg); gl.uniform4fv(PT.u.how, how); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, NT); }
      }
      if ((all || s.only === 'body') && W > .15) { use(PV); if (d) gl.uniform1f(PV.u.px, Math.max(1, px)); Kit.bind(gl, PV.u, 'A', 0, bodyT); Kit.bind(gl, PV.u, 'LIDS', 1, lidsT); if (day) { gl.uniform3fv(PV.u.paper, s.col.bg); Kit.bind(gl, PV.u, 'SKIN', 2, skinT); } gl.bindVertexArray(vn); gl.drawElements(gl.TRIANGLE_STRIP, net.length, gl.UNSIGNED_SHORT, 0); }
      if ((all || s.only === 'rays') && W > .15) { use(PL); gl.uniform4f(PL.u.S, ...wide(.58, more), ...wide(1.4, more)); gl.bindVertexArray(va); gl.drawElements(gl.TRIANGLE_STRIP, upto[d === 0 ? nl : d === 1 ? nl * .36 | 0 : nl * by(.30, .12) | 0], gl.UNSIGNED_INT, 0); }
      gl.bindVertexArray(null); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); if (own) { gl.bindFramebuffer(gl.FRAMEBUFFER, v.fb); gl.viewport(0, 0, v.W, v.H); gl.useProgram(PI.p); Kit.bind(gl, PI.u, 'A', 0, own); gl.uniform3fv(PI.u.paper, s.col.bg); Kit.cover(gl); }
    }
    const WHERE = { mouth: [563, 684], eyes: [562, 478], heart: [562, 1068], crown: [562, 300] };
    reset();
    return {
      step, draw, reset, where: k => WHERE[k],
      free() { for (const t of sheets.values()) Kit.drop(gl, t); sheets.clear(); if (day) Kit.drop(gl, hemT, skinT); Kit.drop(gl, bodyT, lidsT, discT, mapA, mapB, past); for (const b of [vb, eb, nb, sb, ubo]) gl.deleteBuffer(b); for (const a of [va, vn, vs_, empty]) gl.deleteVertexArray(a); for (const P of programs) gl.deleteProgram(P.p); }
    };
  }
};
