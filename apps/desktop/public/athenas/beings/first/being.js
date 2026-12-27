// first: a being made of nothing but currents, with a star in the middle of her chest.
// She is not a picture that is bent. She is about 10 000 currents, each a real curve drawn at the size of the screen, with the soft light between them, 3 800 dots of light and a star.
// Every point knows its way: how far it is from the star, measured along the currents. Whatever travels through her (voice, breath, waking, thought) is one rule on that number.
// Everything is added up as one amount of light, and only the sum becomes colour (COMPOSE): little is dark petrol, more is cyan, much is white. How it is taken from the picture: prep/.
// Three things are kept apart: where she is (MOVE), how much light there is (LIT, GROW), and what the light is made of (COMPOSE).
// By day (look: 'day') the third one is another: the dark between the currents is her body, deep water with an edge (WATER). Inside it a current is light, outside, on the paper, the same current is ink. Every point asks the water, so a strand that moves across the edge changes by itself.
(window.AVATAR = window.AVATAR || {}).first = {
  w: 1122, h: 1402, picture: 'first', lights: ['night', 'dusk', 'day'], line: 944,
  face: [573, 400, 214], sign: [573, 360, 330], eyes: [[489, 349, 50, 20], [651, 349, 50, 20]], mouth: [574, 502],
  data: ['data/maps.js'], only: { night: ['data/lines.js', 'data/dots.js', 'data/soft.js'], day: ['data/day-lines.js', 'data/day-dots.js', 'data/day-soft.js', 'data/day-mask.js', 'data/day-maps.js'] },
  async make(gl, { data, Kit, look, noise, random, deep, card }) {
    const { mix, clamp, smooth } = Kit, weak = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(card || '');
    const G = 8, MX = -64, MY = -32, MW = 157, MH = 229, SX0 = -60, SY0 = -40, SW = 1242, SH = 1760, STAR = [572.9, 944.3], DAY = look === 'day', of = k => data[DAY ? 'day-' + k : k];
    // by day every light is written down twice: as light (o) and as ink (k.r, of the person: k.b). k.g is the distance to the edge of the water, + 10, k.a how far it has soaked in
    const OUT = DAY ? 'layout(location=0)out vec4 o;layout(location=1)out vec4 k;' : 'out vec4 o;', INK = x => DAY ? x : '';

    // ---------- programs: all are handed to the driver at once, so that nobody waits for one after the other ----------
    const programs = [], make = (vs, fs, name) => { const P = { p: gl.createProgram(), u: {}, vs, fs, name }; for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); gl.attachShader(P.p, x); gl.deleteShader(x); } gl.linkProgram(P.p); programs.push(P); return P; };
    async function ready() {
      const par = gl.getExtension('KHR_parallel_shader_compile'); for (const P of programs) { while (par && !gl.isContextLost() && !gl.getProgramParameter(P.p, par.COMPLETION_STATUS_KHR)) await new Promise(r => setTimeout(r, 5));
        if (!gl.getProgramParameter(P.p, gl.LINK_STATUS)) { const q = Kit.program(gl, P.vs, P.fs, P.name); void q.u; throw new Error(P.name + ': the program does not link'); }
        for (let i = 0; i < gl.getProgramParameter(P.p, gl.ACTIVE_UNIFORMS); i++) { const k = gl.getActiveUniform(P.p, i).name; P.u[k.replace('[0]', '')] = gl.getUniformLocation(P.p, k); } const b = gl.getUniformBlockIndex(P.p, 'Her'); if (b !== gl.INVALID_INDEX) gl.uniformBlockBinding(P.p, b, 0); P.vs = P.fs = ''; }
    }

    // ---------- unpack ----------
    const [raw, mraw, draw_, softT, eyesT] = await Promise.all([Kit.bytes(of('lines'), true), Kit.bytes(data.maps, true), Kit.bytes(of('dots'), true), Kit.image(gl, of('soft')), Kit.image(gl, of('eyes'))]);
    const dv = new DataView(raw.buffer, raw.byteOffset), nl = dv.getUint32(0, true), np = dv.getUint32(4, true); let at = 8;
    const len = new Uint16Array(raw.slice(at, at + nl * 2).buffer); at += nl * 2; const kinds = raw.subarray(at, at + nl); at += nl; const plane = () => { const p = raw.subarray(at, at + np); at += np; return p; };
    const xy = [0, 1].map(() => { const a = plane(), b = plane(), c = plane(), o = new Float32Array(np); let k = 0; for (let l = 0; l < nl; l++) { let v = 0, d = 0; for (let i = 0; i < len[l]; i++, k++) { const z = a[k] | b[k] << 8 | c[k] << 16, s = z & 1 ? -(z + 1) / 2 : z / 2; if (i === 0) v = s; else { d = i === 1 ? s : d + s; v += d; } o[k] = v / 32 - 200; } } return o; });
    const undo = () => { const p = plane(), o = new Uint8Array(np); let k = 0; for (let l = 0; l < nl; l++) { let v = 0; for (let i = 0; i < len[l]; i++, k++) o[k] = v = i ? v + p[k] & 255 : p[k]; } return o; }, amp = [0, 1, 2, 3].map(undo);
    const half = new Uint16Array(mraw.buffer.slice(mraw.byteOffset, mraw.byteOffset + mraw.byteLength)), cells = MW * MH * 4, mapA = Kit.texture(gl, { w: MW, h: MH, as: 'rgba16f', data: half.subarray(0, cells) }), mapB = Kit.texture(gl, { w: MW, h: MH, as: 'rgba16f', data: half.subarray(cells, cells * 2) });
    const num = h => { const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, f = h & 1023; return s * (e ? 2 ** (e - 15) * (1 + f / 1024) : f * 2 ** -24); }, maps = new Float32Array(cells); for (let i = 0; i < cells; i++) maps[i] = num(half[i]);
    const ask = (x, y, c) => { let u = clamp((x - MX) / G, 0, MW - 1.001), v = clamp((y - MY) / G, 0, MH - 1.001); const i = u | 0, j = v | 0, q = (j * MW + i) * 4 + c; u -= i; v -= j; return (maps[q] * (1 - u) + maps[q + 4] * u) * (1 - v) + (maps[q + MW * 4] * (1 - u) + maps[q + MW * 4 + 4] * u) * v; };

    // by day: the water. Where it is (two layers, hair and body, distance to the edge), when it arrives, and how free a strand beside it may move
    let maskT = null, waterT = null, free = () => 1, hold = free; if (DAY) {
      const [img, r] = await Promise.all([Kit.image(gl, data['day-mask'], { mips: false }), Kit.bytes(data['day-maps'], true)]), w = 311, h = 441, n = w * h, Z = [0, 1, 2, 3].map(c => { const o = new Float32Array(n), a = c * 3 * n; for (let y = 0, k = 0; y < h; y++) { let v = 0; for (let x = 0; x < w; x++, k++) { const z = r[a + k] | r[a + n + k] << 8 | r[a + 2 * n + k] << 16; v += z & 1 ? -(z + 1) / 2 : z / 2; o[k] = v; } } return o; });
      const ways = new Float32Array(n * 4); for (let i = 0; i < n; i++) { ways[i * 4] = Z[0][i] / 4000; ways[i * 4 + 1] = Z[1][i] / 4000; ways[i * 4 + 2] = Z[2][i] / 32000; ways[i * 4 + 3] = Z[3][i] / 32000; } maskT = img; const fine = !!gl.getExtension('OES_texture_float_linear'); waterT = Kit.texture(gl, { w, h, as: fine ? 'rgba32f' : 'rgba16f', data: fine ? ways : null }); if (!fine) { gl.bindTexture(gl.TEXTURE_2D, waterT.t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, ways); }
      const at = (z, x, y) => { let u = clamp((x - SX0) / 4, 0, w - 1.001), v = clamp((y - SY0) / 4, 0, h - 1.001); const i = u | 0, j = v | 0, q = j * w + i; u -= i; v -= j; return ((z[q] * (1 - u) + z[q + 1] * u) * (1 - v) + (z[q + w] * (1 - u) + z[q + w + 1] * u) * v) / 32000; }; free = (x, y) => at(Z[2], x, y); hold = (x, y) => at(Z[3], x, y);
    }

    // ---------- the currents: two corners per point, one strip per curve, the strongest first ----------
    // a corner: x y (points x 32, + 200) | core narrow, wide, flank right, left | way / 2400, loose | own number, second one, how far it may leave its neighbours, kind (0 hair, 1 body, 2 face, 3 root) | direction, order
    const SIZE = 20, buf = new ArrayBuffer(np * 2 * SIZE), u16 = new Uint16Array(buf), u8 = new Uint8Array(buf), i8 = new Int8Array(buf), idx = new Uint32Array(np * 2 + nl), upto = new Uint32Array(nl + 1), first = new Uint32Array(nl), wayOf = new Float32Array(np), long = new Float32Array(nl); {
      const R = random(11); let k = 0, q = 0, v = 0; for (let l = 0; l < nl; l++) {
        const n = len[l], kind = kinds[l] & 3, open = kinds[l] >> 2, r1 = R() * 255 | 0, r2 = R() * 255 | 0, k0 = first[l] = k; let L = 0; for (let i = 1; i < n; i++) L += Math.hypot(xy[0][k0 + i] - xy[0][k0 + i - 1], xy[1][k0 + i] - xy[1][k0 + i - 1]); long[l] = L; let arc = 0;
        for (let i = 0; i < n; i++, k++) {
          const a = i ? k - 1 : k, b = i < n - 1 ? k + 1 : k, dx = xy[0][b] - xy[0][a], dy = xy[1][b] - xy[1][a], D = Math.hypot(dx, dy) || 1; if (i) arc += Math.hypot(xy[0][k] - xy[0][k - 1], xy[1][k] - xy[1][k - 1]);
          const x = xy[0][k], y = xy[1][k], way = wayOf[k] = kind === 0 ? 740 + 1000 * ask(x, y, 1) : kind === 2 ? 362 + Math.abs(583 - y) + 1.05 * Math.abs(x - 573) : kind === 3 ? 640 + (y - 1402) * 1.0 : 1000 * ask(x, y, 0), loose = kind === 0 ? ask(x, y, 2) * hold(x, y) : kind === 3 ? smooth(0, 260, y - 1402) * .5 : 0;
          // a current is free in its middle; at its ends only where nothing else is
          const e0 = open & 1 ? 1 : smooth(0, Math.min(150, L * .42), arc), e1 = open & 2 ? 1 : smooth(0, Math.min(150, L * .42), L - arc), own = kind ? 0 : DAY ? free(x, y) : e0 * e1 * clamp(L / 170);
          for (let s = 0; s < 2; s++) { const e = (k * 2 + s) * SIZE; u16[e / 2] = Math.round((x + 200) * 32); u16[e / 2 + 1] = Math.round((y + 200) * 32); for (let c = 0; c < 4; c++) u8[e + 4 + c] = amp[c][k]; u16[e / 2 + 4] = clamp(way / 2400) * 65535; u16[e / 2 + 5] = clamp(loose) * 65535; u8[e + 12] = r1; u8[e + 13] = r2; u8[e + 14] = own * 255; u8[e + 15] = kind * 85; i8[e + 16] = Math.round(dx / D * 127); i8[e + 17] = Math.round(dy / D * 127); i8[e + 18] = Math.min(127, l / nl * 127); idx[q++] = v++; }
        } idx[q++] = 0xffffffff; upto[l + 1] = q; } }
    const vb = Kit.buffer(gl, new Uint8Array(buf)), eb = gl.createBuffer(), va = gl.createVertexArray(); gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    for (const [i, n, t, o] of [[0, 2, gl.UNSIGNED_SHORT, 0], [1, 4, gl.UNSIGNED_BYTE, 4], [2, 2, gl.UNSIGNED_SHORT, 8], [3, 4, gl.UNSIGNED_BYTE, 12], [4, 4, gl.BYTE, 16]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, true, SIZE, o); } gl.bindVertexArray(null);
    // the soft light hangs on a net, a knot every 12 points
    const GAP = 12, NX = Math.floor(SW / GAP) + 2, NY = Math.floor(SH / GAP) + 2, net = new Uint16Array((NY - 1) * (NX * 2 + 1)); { let q = 0; for (let y = 0; y < NY - 1; y++) { for (let x = 0; x < NX; x++) { net[q++] = y * NX + x; net[q++] = (y + 1) * NX + x; } net[q++] = 0xffff; } } const nb = gl.createBuffer(), vn = gl.createVertexArray(); gl.bindVertexArray(vn); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, nb); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, net, gl.STATIC_DRAW); gl.bindVertexArray(null);
    const empty = gl.createVertexArray();
    // the dots. Each one hangs on the current it lies on: x y height width | way, loose, own, kind | direction, own numbers
    const DB = new DataView(draw_.buffer, draw_.byteOffset), ND = draw_.length / 12, dots = new Float32Array(ND * 13); for (let i = 0; i < ND; i++) {
      const o = i * 13, x = DB.getUint16(i * 12, true) / 32 - 200, y = DB.getUint16(i * 12 + 2, true) / 32 - 200, t = DB.getInt32(i * 12 + 8, true), e = Math.max(0, t) * 2 * SIZE; dots[o] = x; dots[o + 1] = y; dots[o + 2] = DB.getUint16(i * 12 + 4, true) / 8000; dots[o + 3] = DB.getUint16(i * 12 + 6, true) / 8000;
      if (t >= 0) { dots[o + 4] = u16[e / 2 + 4] / 65535; dots[o + 5] = u16[e / 2 + 5] / 65535; dots[o + 6] = u8[e + 14] / 255; dots[o + 7] = u8[e + 15] / 255; dots[o + 8] = i8[e + 16] / 127; dots[o + 9] = i8[e + 17] / 127; dots[o + 10] = u8[e + 12] / 255; dots[o + 11] = u8[e + 13] / 255; } else { dots[o + 4] = (y < 740 ? .3 + ask(x, y, 1) / 2.4 : ask(x, y, 0) / 2.4); dots[o + 5] = ask(x, y, 2); dots[o + 7] = y < 740 ? 0 : 1 / 3; dots[o + 8] = 1; } dots[o + 12] = (i * .61803) % 1; }
    const dbuf = Kit.buffer(gl, dots), vd = gl.createVertexArray(); gl.bindVertexArray(vd); gl.bindBuffer(gl.ARRAY_BUFFER, dbuf); for (const [i, n, o] of [[0, 4, 0], [1, 4, 16], [2, 4, 32], [3, 1, 48]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 52, o); gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
    // the paths of the sparks: the longest currents, 64 places on each. Two rows: x y way loose | own, kind + direction packed, numbers
    const PN = 512, PATH = 64, paths = new Float32Array(PATH * PN * 2 * 4), plen = new Float32Array(PN), pkind = new Uint8Array(PN); let NPATH = 0; {
      const o = [...Array(nl).keys()].filter(l => long[l] > 110 && (kinds[l] & 3) < 3).sort((a, b) => long[b] * (1.2 - b / nl) - long[a] * (1.2 - a / nl)).slice(0, PN); NPATH = o.length; o.forEach((l, j) => { plen[j] = long[l]; pkind[j] = kinds[l] & 3; let i = first[l], arc = 0; const end = first[l] + len[l] - 1; for (let u = 0; u < PATH; u++) { const want = long[l] * u / (PATH - 1); let d = 0; while (i < end && (d = Math.hypot(xy[0][i + 1] - xy[0][i], xy[1][i + 1] - xy[1][i])) + arc < want) { arc += d; i++; } const f = i < end ? clamp((want - arc) / (d || 1)) : 0, n = Math.min(end, i + 1), e = i * 2 * SIZE, a = (j * 2 * PATH + u) * 4, b = a + PATH * 4; paths[a] = mix(xy[0][i], xy[0][n], f); paths[a + 1] = mix(xy[1][i], xy[1][n], f); paths[a + 2] = mix(wayOf[i], wayOf[n], f) / 2400; paths[a + 3] = u16[e / 2 + 5] / 65535; paths[b] = u8[e + 14] / 255 + 4 * (kinds[l] & 3); paths[b + 1] = u8[e + 12] / 255; paths[b + 2] = i8[e + 16] / 127; paths[b + 3] = i8[e + 17] / 127; } }); }
    const pathT = Kit.texture(gl, { w: PATH, h: PN * 2, as: 'rgba32f', data: paths, smooth: false });

    // ---------- what all her parts share ----------
    // uT: time of the water, time of the light, how much it moves, breath. uHead, uLate: yaw, pitch, roll now and a moment ago (the hair follows late), lean. uWake: how far awake, front of light in the body, in the head, in the hair.
    // uMouth: opening in points, how wide, how round, pressed. uVoice: on, loud, beat, smile. uEyes: closed left, right, x, y. uMore: brow, listening, thinking, very small on the screen.
    // uPartA: mind, eyes, voice, tone. uPartB: hear, draw, all together, light of all. uTouch: x, y, strength. uStar: size, light, warm, flare
    const HER = `layout(std140) uniform Her{vec4 uT,uHead,uLate,uWake,uMouth,uVoice,uEyes,uMore,uPartA,uPartB,uTouch,uStar;};
uniform sampler2D PAST,MAPA,MAPB;
float hash1(float n){uint x=uint(int(n))*1597334673u;x^=x>>15;x*=2246822519u;x^=x>>13;return float(x)*(2./4294967295.)-1.;}
float n1(float x,float s){float i=floor(x),f=x-i;f=f*f*f*(f*(f*6.-15.)+10.);i+=floor(s*911.);return mix(hash1(i),hash1(i+1.),f);}
float said(float s){return textureLod(PAST,vec2((clamp(s,0.,1.55)*40.+.5)/64.,.25),0.).r;} // how loud she was s seconds ago
float ear(float s){return textureLod(PAST,vec2((clamp(s,0.,1.55)*40.+.5)/64.,.75),0.).r;}  // and the person
vec4 mapA(vec2 p){return textureLod(MAPA,((p-vec2(${MX}.,${MY}.))/${G}.+.5)/vec2(${MW}.,${MH}.),0.);} // way in the body, in the hair (/1000), loose, hair
vec4 mapB(vec2 p){return textureLod(MAPB,((p-vec2(${MX}.,${MY}.))/${G}.+.5)/vec2(${MW}.,${MH}.),0.);} // face, body, light
float blob(vec2 p,float x,float y,float a,float b){vec2 q=(p-vec2(x,y))/vec2(a,b);return exp(-dot(q,q));}\n`;
    // ---------- MOVE ----------
    // the mouth: how a point of her face moves when the lips part. Forwards for the curves, backwards for the picture. The corners carry the trace of a smile, and let it go
    const LIPS = `const float MEET[27]=float[27](489.9,491.2,492.9,494.9,496.6,498.,499.,499.7,500.3,501.,501.7,502.5,503.,503.2,502.9,502.3,501.4,500.7,499.7,498.9,498.,497.1,495.7,493.7,491.3,489.4,488.3);
float parting(float x){float i=clamp((x-510.)/5.,0.,25.999);int k=int(i);float f=fract(i);return mix(MEET[k],MEET[k+1],f);}
float gap(float u){float e=clamp((uMouth.y-1.)*5.,0.,1.);u=abs(u)/mix(mix(.975-.0036*uMouth.x,.975,e),.97-.002*uMouth.x,uMouth.z);return u<1.?pow(1.-u*u,mix(mix(.74-.0035*uMouth.x,.62,e),.56,uMouth.z)):0.;}
bool nearLips(vec2 p){return abs(p.x-574.)<150.&&p.y>440.&&p.y<700.;}
vec2 lips(vec2 p){float y=p.y-parting(p.x),u=(p.x-574.5)/61.5,a=abs(u),s=uMouth.y-1.,G=uMouth.x;vec2 d=vec2((p.x-574.5)*s*exp(-y*y/(y>0.?1100.:420.))*(1.-smoothstep(.85,2.,a)),0.);
float jaw=exp(-u*u/3.6)*(1.-smoothstep(1.5,2.4,a));
if(y>=0.)d.y=.88*G*mix(gap(u),.84*jaw,smoothstep(20.,58.,y))*(1.-smoothstep(92.,190.,y));else d.y=-.12*G*gap(u)*(1.-smoothstep(-13.,-42.,y));
float o=smoothstep(0.,9.,G),corner=smoothstep(.42,1.,a)*(1.-smoothstep(1.05,1.75,a)),b=min(a,1.);// open, the line between the lips becomes an even bow, and its corners sink to half the height of the opening
d.y+=corner*exp(-y*y/520.)*(6.2*(1.-uVoice.w)*(1.-o)-8.*max(s,0.));d.y+=o*(500.5+.36*G*b*b-parting(p.x))*(1.-smoothstep(1.,1.8,a))*exp(-y*y/900.);
if(y>0.)d.y-=uLate.w*smoothstep(0.,6.5,y)*(1.-smoothstep(22.,62.,y))*(1.-smoothstep(.55,1.,a));
d.y-=y*.26*uMouth.w*exp(-y*y/330.)*(1.-smoothstep(.7,1.25,a));return d;}\n`;
    const MOVE = `float dome(vec2 p){return 84.*mapB(p).w+26.*blob(p,573.,428.,20.,46.);}
// p: where it is in the picture. way and loose: in the hair. who: how much of it is hair, face. own: number of the current, how far it may leave the others, its direction
vec2 move(vec2 o,float way,float loose,vec2 who,vec4 own){vec2 p=o;if(nearLips(o))p+=lips(o)*(1.-who.x);float t=uT.x,side=o.x<577.?0.:1.,still=uT.z;
p.y-=uMore.x*7.*(blob(o,492.,304.,60.,17.)+blob(o,654.,304.,60.,17.))*(1.-who.x);
if(loose>.001){float h=(way-740.)/1000.,k=loose*still;// still water: broad waves run from the crown to the ends, each side has its own
vec2 w=vec2(36.*n1(h*2.3-t*.200,.13+side*.4)+11.*n1(h*5.1-t*.30+o.y*.0022,.37+side*.2),27.*n1(h*2.0-t*.172+3.,.71+side*.13)+9.*n1(h*4.6-t*.27+o.x*.002,.53+side*.31));p+=w*k;
// and every strand has a little of its own, so that crossings open and close. Always in one direction: along its own normal it would fold over in a narrow bend
${DAY ? 'p+=own.y*loose*still*(11.*vec2(n1((o.y+.6*o.x)/105.-t*.21,.3),n1((o.x-.6*o.y)/105.+t*.18,.8))+4.*vec2(n1((o.y-o.x)/64.-t*.33,.45),n1((o.x+o.y)/64.-t*.29,.15)));' /* ink on paper frays when two threads of one strand part, so by day the water between them moves them together */ : 'float r=own.x;vec2 n=vec2(cos(r*157.),sin(r*157.));p+=n*own.y*loose*still*(15.*n1(t*.15+r*57.,r)+9.*n1(h*3.6-t*.25+r*31.,r*.7+.1));'}}
float up=1.-smoothstep(880.,1330.,o.y);p.y-=uT.w*1.9*up;
vec2 d=p-uTouch.xy;p+=d*exp(-dot(d,d)/7000.)*uTouch.z*.18*loose;
float any=who.x*smoothstep(1010.,600.,o.y)*mix(1.,min(1.,loose*3.),smoothstep(540.,670.,o.y))+who.y,neck=smoothstep(745.,590.,o.y),h=mix(neck*neck,1.,any);if(h>0.){vec3 v=mix(uHead.xyz,uLate.xyz,who.x*loose)*h*(1.-.30*who.x*loose),s=sin(v),c=cos(v);
float z=(who.y>.001?dome(o)*who.y:0.)+who.x*(34.*smoothstep(330.,60.,o.y)*(1.-loose)-46.*loose);vec2 m=vec2(573.,470.);d=p-m;p=m+vec2(d.x*c.x+z*s.x,d.y*c.y-z*s.y);m=vec2(573.,690.);d=p-m;p=m+vec2(d.x*c.z-d.y*s.z,d.x*s.z+d.y*c.z);}
return vec2(573.,944.)+(p-vec2(573.,944.))*(1.+uHead.w);}\n`;
    // ---------- GROW: waking. One growth from one source. The currents run out of the star, the line of light climbs to the crown, from there the hair pours and rises ----------
    const GROW = `float front(float kind){return kind<.5?uWake.w:kind>1.5&&kind<2.5?uWake.z:uWake.y;} // where the light has arrived, for hair, face, body
// x: how much of it is there, y: how close the head of the light is
float waits(vec2 o,float way,float kind){if(uWake.x>.9999||kind<.5)return 0.;float a=abs(o.x-573.);if(kind>1.5&&kind<2.5)return max(0.,935.+.4*a+.12*abs(o.y-400.)-way);/* the features stay dark until the sides unfold, then all come at once, from the middle outwards. What climbs before is a line of its own (PW) */return smoothstep(960.,1150.,o.y)*(60.+way*.28)+200.*smoothstep(3.,16.,a)*smoothstep(740.,650.,o.y)*(1.-smoothstep(100.,170.,a))+smoothstep(14.,90.,a)*smoothstep(815.,690.,o.y)*(1.-smoothstep(170.,300.,a))*245.;}
vec2 grown(float way,float late,float kind){if(uWake.x>.9999)return vec2(1.,0.);float d=front(kind)-way-late;return vec2(smoothstep(0.,kind<.5?380.:kind>1.5&&kind<2.5?300.:190.,d),exp(-pow((d-26.)/(kind<.5?70.:44.),2.)));}
vec2 rise(vec2 o,float way,float loose){if(uWake.x>.9999)return vec2(0.);float k=1.-smoothstep(0.,480.,uWake.w-way);k*=k;return ${DAY ? '.2*' : ''}k*loose*vec2(-(o.x-573.)*.30,70.+20.*sin(o.x*.013));}\n` + (DAY ? `
// by day she wakes as a drop that swells into her form, and all light comes with the water. How many points behind its front is this place? (below 0: still paper)
uniform highp sampler2D WATER;vec4 water(vec2 p){return textureLod(WATER,((p-vec2(${SX0}.,${SY0}.))/4.+.5)/vec2(311.,441.),0.);}
float reach(vec2 p,int c){float a=water(p)[c],e=c==0?6.:4.;vec2 g=vec2(water(p+vec2(e,0.))[c]-water(p-vec2(e,0.))[c],water(p+vec2(0.,e))[c]-water(p-vec2(0.,e))[c])/(2.*e);return (uWake.x-a)/max(length(g),2.5e-4);}
vec2 soaked(vec2 p,float kind,float r){if(uWake.x>.9999)return vec2(1.,0.);float T=reach(p,kind<.5?1:0),on=smoothstep(0.,kind<.5?26.:30.,T);if(kind>1.5&&kind<2.5)on=smoothstep(2.,26.,T)*mix(.10,1.,smoothstep(.280,.308,uWake.x));/* lids, nose and lips begin together, as soon as the dark has passed them */
else if(kind>.5)on=max(on,.22*step(.95,r)*smoothstep(-80.,-8.,T));return vec2(on,exp(-pow((T-30.)/38.,2.)));}
// what lies under the hair is not drawn on the paper before the hair is there. Only a few fine currents run ahead of the drop
float onPaper(vec2 p,float kind){return uWake.x>.9999||kind<.5?1.:reach(p,0)<0.?1.:smoothstep(.01,.05,uWake.x-water(p).g);}\n` : '');
    // ---------- LIT: how bright is this place now? ----------
    const LIT = `float when(float way,float kind){return kind<.5?.42+(way-740.)/1150.:kind>1.5&&kind<2.5?.16+(way-450.)/1500.:way/2100.;} // seconds from the star to here
float lit(vec2 o,float way,float kind,float r){float t=uT.y,hair=kind<.5?1.:0.,face=kind>1.5&&kind<2.5?1.:0.,body=1.-hair-face;
// currents flow: broad, slow, each with its own pace; and the breath of the star runs through all of them
float g=exp(uT.z*((.20+.18*hair-.10*face)*n1(way/210.-t*(.40+.16*r)+r*37.,r)+.16*n1(way/520.-t*.27,.27)+(.30-.18*face)*n1(way/120.-t*(.62+.3*r)+r*61.,r*.6+.2)));g*=1.+uT.w*.07*(1.-.5*face);
float dt=when(way,kind),mid=exp(-pow((o.x-573.)/11.,2.))*smoothstep(575.,600.,o.y)*smoothstep(960.,930.,o.y);
if(uVoice.x>.002){float v=said(dt),up=said((944.-o.y)/2300.),m=blob(o,574.,505.,92.,64.)*(1.-hair);
g*=1.+uVoice.x*(hair*(1.40*v-.20)+face*(.95*v+.60*m*uVoice.y-.17)+body*(.92*v*(1.-.35*smoothstep(300.,900.,way))-.17)+mid*1.0*up);}
g*=1.-.16*uMore.y*(1.-.6*face);
if(uMore.z>.002){float net=blob(o,573.,190.,270.,150.),down=body*(.56-.20*smoothstep(690.,590.,o.y));g*=1.-uMore.z*(down+.10*face)+uMore.z*net*(.55+.26*n1(t*.5+way/300.,.61));}
if(uPartB.z<.999){float m=blob(o,573.,130.,300.,130.),e=blob(o,492.,350.,80.,50.)+blob(o,654.,350.,80.,50.),v=blob(o,573.,505.,80.,60.)+blob(o,573.,690.,90.,120.),c=blob(o,573.,944.,190.,170.),h=hair*smoothstep(190.,300.,o.y),d=body*smoothstep(150.,330.,abs(o.x-573.)),all=m+e+v+c+h+d+.05;
g*=mix(.16,1.,(m*uPartA.x+e*uPartA.y+v*uPartA.z+c*uPartA.w+h*uPartB.x+d*uPartB.y+.05*uPartB.z)/all);}
float q=length(o-uTouch.xy);return g*(1.+uTouch.z*.55*exp(-q*q/9000.));}
// the person's voice: it comes in from both sides through the hair at the height of her ears, and flows down the neck to the star. x: how much of the light is theirs
float theirs(vec2 o,float hair){if(uMore.y<.002)return 0.;vec2 p=vec2(abs(o.x-573.),o.y);float best=0.;const vec2 A[5]=vec2[5](vec2(520.,470.),vec2(330.,395.),vec2(160.,420.),vec2(92.,640.),vec2(0.,944.));float s=0.;
for(int i=0;i<4;i++){vec2 a=A[i],b=A[i+1]-a;float L=length(b),u=clamp(dot(p-a,b)/(L*L),0.,1.),d=length(p-a-b*u),w=i<2?mix(95.,34.,(float(i)+u)*.5):mix(30.,20.,u*float(i-2));float in_=i<2?.35+.65*hair:1.-hair;best=max(best,in_*exp(-d*d/(w*w))*(.20+1.05*ear((s+L*u)/1050.))*smoothstep(0.,120.,s+L*u+20.));s+=L;}
return uMore.y*min(best,1.);}\n`;
    const MAPS = `float wayOf(vec2 p,vec4 a,float kind){return kind<.5?740.+a.y*1000.:kind>1.5?362.+abs(583.-p.y)+1.05*abs(p.x-573.):p.y>1402.?640.+p.y-1402.:a.x*1000.;}\n`;

    // ---------- the soft light. Lids and lips are moved in here, backwards ----------
    const PV = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${LIPS}${MOVE}${GROW}${LIT}${MAPS}out vec2 p;out vec2 g;out float lid;
void main(){p=vec2(gl_VertexID%${NX},gl_VertexID/${NX})*${GAP}.+vec2(${SX0}.,${SY0}.);vec4 a=mapA(p),b=mapB(p);float h=a.w,f=b.x,s=b.y,sum=h+f+s+1e-3;h/=sum;f/=sum;s/=sum;float wh=wayOf(p,a,0.),wf=wayOf(p,a,2.),wb=wayOf(p,a,1.);
vec2 q=move(p,wh,a.z*h,vec2(h,f),vec4(.5,0.,0.,0.));if(nearLips(p))q-=lips(p)*(1.-h);
float e=${DAY ? /* on her shoulders the glow does not wait for the hair */'h*lit(p,wh,0.,.5)*max(soaked(p,0.,0.).x,smoothstep(600.,720.,p.y)*soaked(p,1.,0.).x)+f*lit(p,wf,2.,.5)*soaked(p,2.,0.).x+s*lit(p,wb,1.,.5)*soaked(p,1.,0.).x' : 'h*lit(p,wh,0.,.5)*grown(wh,240.,0.).x+f*lit(p,wf,2.,.5)*grown(wf,60.+max(waits(p,wf,2.),930.-wf),2.).x+s*lit(p,wb,1.,.5)*grown(wb,245.+waits(p,wb,1.),1.).x'};g=vec2(e*uPartB.w,theirs(p,h));lid=1.;gl_Position=place(q);}`, `#version 300 es
precision highp float;${HER}${LIPS}${Kit.GLSL.cubic}uniform sampler2D A,EYES;uniform float px;in vec2 p,g;in float lid;${OUT}
const float UP[58]=float[58](361.5,361.5,360.9,357.6,353.9,350.5,347.4,344.5,341.9,339.7,337.9,336.7,336.1,335.7,335.8,336.2,337.2,338.4,340.3,342.5,345.8,348.6,349.6,350.2,350.7,351.2,351.7,352.,352.,361.5,361.4,359.5,355.9,352.4,349.,345.7,342.9,340.5,338.5,336.9,336.,335.5,335.4,335.7,336.3,337.4,338.8,340.9,343.4,346.6,348.4,349.5,350.2,350.7,351.2,351.7,352.,352.);
const float LOW[58]=float[58](361.5,361.5,361.6,362.5,362.6,361.5,360.5,359.9,359.8,360.,360.4,360.8,361.,361.1,361.,360.7,360.,359.1,357.7,355.7,352.1,349.3,349.7,350.2,350.7,351.2,351.7,352.,352.,361.5,361.5,362.2,362.8,362.,360.9,359.9,359.5,359.2,359.3,359.6,359.9,360.1,360.,359.5,358.8,357.6,355.9,353.7,351.2,349.2,348.8,349.6,350.2,350.7,351.2,351.7,352.,352.);
const float SHUT[58]=float[58](366.,366.,365.7,364.2,363.,362.7,363.1,363.8,364.8,365.8,366.8,367.6,368.2,368.7,368.8,368.8,368.6,368.2,367.2,366.2,365.,363.2,361.1,358.8,356.3,353.1,350.2,349.,349.,366.,366.,365.,363.3,362.7,363.,363.8,364.8,365.8,366.7,367.5,368.2,368.7,368.9,368.9,368.7,368.2,367.5,366.5,365.,363.5,361.6,359.4,357.,354.2,351.7,350.1,349.,349.);
vec3 lids(int e,float u){float i=clamp((u-28.)/4.,0.,27.999),f=fract(i);int k=int(i)+e*29;return mix(vec3(UP[k],LOW[k],SHUT[k]),vec3(UP[k+1],LOW[k+1],SHUT[k+1]),f);}
float her(vec2 q){vec2 z=vec2(${SW}.,${SH}.),u=(q-vec2(${SX0}.,${SY0}.)+.5)/z;float c=max(px<.99?texCubic(A,u,z).g:textureLod(A,u,max(0.,log2(px))).g,0.);return c*c*4.5;}
float shut(int e,vec2 q){vec2 l=q-vec2(e==0?422.:584.,308.);l=clamp(l,vec2(1.),vec2(134.,78.))+vec2(float(e)*136.,0.);vec2 z=vec2(272.,128.);float c=max(px<.99?texCubic(EYES,(l+.5)/z,z).g:textureLod(EYES,(l+.5)/z,clamp(log2(px),0.,3.)).g,0.);return c*c*5.;}
float iris(int e,vec2 d){vec2 l=clamp(d+23.5,vec2(1.),vec2(46.))+vec2(float(e)*48.,80.),z=vec2(272.,128.);float c=max(px<.99?texCubic(EYES,(l+.5)/z,z).g:textureLod(EYES,(l+.5)/z,clamp(log2(px),0.,3.)).g,0.);return c*c*5.;}
void main(){vec2 q=p;float h,inner=0.,deep=0.,gain=g.x;
if(nearLips(p)&&p.y<690.){float x=574.5+(p.x-574.5)/uMouth.y,u=(x-574.5)/61.5,y=parting(x),G=uMouth.x*gap(u);vec2 c0=lips(vec2(x,y+.01));float a=y+c0.y-G,b=y+c0.y,s=p.y>(a+b)*.5?1.:-1.;
for(int k=0;k<9;k++){vec2 t=q;t.y=s>0.?max(t.y,parting(t.x)+.01):min(t.y,parting(t.x)-.01);q=p-lips(t);}q.y=s>0.?max(q.y,parting(q.x)+.02):min(q.y,parting(q.x)-.02);
if(G>.3){float w=.8+.3*px+1.6*smoothstep(.45,.9,abs(u))*smoothstep(4.,16.,uMouth.x),v=clamp((p.y-a)/max(b-a,.5),0.,1.);inner=smoothstep(-w,w,p.y-a)*smoothstep(-w,w,b-p.y)*smoothstep(.3,2.5,G);
// inside: petrol dark that has depth, a breath of light rises from below while she sounds, and the rims are lit softly
float m=exp(-u*u*2.6),air=uVoice.y*uVoice.x;float o_=smoothstep(4.,20.,G);deep=mix(.07,.16,o_)+(.07+.24*o_)*v*v*(.35+.65*m)+(.06+.20*air)*o_*exp(-u*u*5.-(v-.42)*(v-.42)*9.)+.10*air*m*v+m*(.12+.14*air)*exp(-(b-p.y)/4.6)+.05*m*exp(-(p.y-a)/2.6);}}
h=her(q);
// open lips have no crease beside them: there the skin from above and from below closes over it
if(uMouth.x>1.&&nearLips(q)){float a=abs(q.x-574.5)/61.5,dy=q.y-parting(q.x),k=smoothstep(1.,9.,uMouth.x)*smoothstep(.70,.90,a)*(1.-smoothstep(1.2,1.4,a));if(k>0.&&abs(dy)<16.){float w=8.*exp(-dy*dy/50.),f=smoothstep(-6.,6.,dy);h=mix(h,mix(her(vec2(q.x,q.y-w)),her(vec2(q.x,q.y+w)),f),k);}}
for(int e=0;e<2;e++){float u=e==0?573.-p.x:p.x-573.;if(p.y<306.||p.y>392.||u<20.||u>146.)continue;float c=e==0?uEyes.x:uEyes.y;vec3 L=lids(e,u);vec2 look=uEyes.zw;float in_=smoothstep(34.,42.,u)*smoothstep(114.,104.,u),win=smoothstep(22.,32.,u)*smoothstep(144.,134.,u)*smoothstep(308.,316.,p.y)*smoothstep(390.,380.,p.y);
float U=L.x-in_*2.4*look.y*(look.y>0.?1.:1.5)*(1.-c)${INK('-1.6*in_*(1.-c)')},l=mix(U,L.z,c),T=314.;
float ball=her(${DAY ? 'vec2(p.x,max(p.y,min(L.x+.8*in_*(1.-c),p.y+2.4)))' : 'p'});{vec2 z=e==0?vec2(493.4,347.2):vec2(646.9,347.),m=z+vec2(17.,-7.5)*look,d=p-m;float r=length(d*vec2(1.,1.)),k=smoothstep(19.6,17.6,r),sh=smoothstep(-.5,9.,p.y-l)*.85+.15,inn=smoothstep(.2,2.4,p.y-U)*smoothstep(.4,2.2,L.y-p.y);ball=mix(ball,iris(e,d)*sh*(.35+.65*uPartA.y),k*inn);
${INK(`// by day the picture has more light in her eyes: a nearly white bow low in the iris, a clear white point, and lighter whites
{float v=.2*px*px,few=1.+.10*smoothstep(1.2,2.6,px);vec2 b=d-vec2(0.,-1.6);float R=length(b),w=4.4+v,bow=smoothstep(.25,.95,b.y/max(R,.01))*exp(-pow(R-7.2,2.)/w)*sqrt(4.4/w);vec2 h_=d-vec2(.2,-3.6);w=1.7+v;ball=ball*(1.+.22*inn)*(1.-.40*inn*exp(-dot(h_,h_)/20.))+inn*uPartA.y*few*(2.7*bow+4.4*exp(-dot(h_,h_)/w)*sqrt(1.7/w));}
`)}// the light of the eye wanders with it: a breath of it on the white beside
ball+=inn*.16*exp(-r*r/900.)*smoothstep(17.,24.,r)*uPartA.y;ball*=1.+.9*uMore.w*inn;}
if(p.y<l){float v=clamp((p.y-T)/(l-T),0.,1.),y0=T+v*(L.x-T),y1=T+v*(L.z-T);float s=smoothstep(0.,1.,c);float o_=p.y>T?her(vec2(p.x,y0)):her(p),n_=shut(e,vec2(p.x,p.y>T?y1:p.y));h=mix(h,mix(o_,n_,s),win);if(c<.001&&abs(U-L.x)<.02)h=mix(h,her(p),1.);}
else{float d=p.y-l,B=L.y+24.,sq=p.y<B?her(vec2(p.x,mix(L.x,B,(p.y-l)/(B-l)))):her(p);ball=mix(sq,ball,smoothstep(.6,5.,L.y-L.x));float n_=shut(e,vec2(p.x,L.z+d)),op=smoothstep(.6,5.,L.y-L.x),k=mix(smoothstep(0.,1.,c),smoothstep(.55,1.,c),op);h=mix(h,mix(ball,n_,k),win);
// the edge of the falling lid keeps its line of light
h+=win*in_*(1.-k)*smoothstep(0.,.15,c)*1.15*smoothstep(1.,7.,L.y-L.x)*exp(-d*d/1.8);}
}
${INK('deep*=.42;')}h=mix(h*gain,deep*min(1.,gain),inner);o=vec4(h*(1.-.97*g.y),h*g.y*1.35,0.,0.);${INK('k=vec4(0.);')}}`, 'soft');

    // ---------- the currents ----------
    const TOP = 3.4, CORNER = `vec2 home(vec2 p){return p*2047.96875-200.;}\n`;
    const PL = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${LIPS}${MOVE}${GROW}${LIT}${CORNER}layout(location=0)in vec2 a_;layout(location=1)in vec4 amp;layout(location=2)in vec2 wl;layout(location=3)in vec4 own;layout(location=4)in vec4 dir;uniform float fine;out float d;out vec4 A;out float w;${INK('out float dry;')}
void main(){vec2 p=home(a_),t=normalize(dir.xy+1e-5);float way=wl.x*2400.,loose=wl.y,kind=floor(own.w*3.+.5),hair=kind<.5?1.:0.,face=kind==2.?1.:0.;vec2 who=vec2(hair,face);${INK('dry=onPaper(p,kind);')}
vec2 gr=${DAY ? 'mix(soaked(p,kind,own.x),' : ''}grown(way,(kind==1.||kind==3.?110.*dir.z+130.*own.x+waits(p,way,1.):kind==2.?90.*own.x+waits(p,way,2.):150.*own.x+90.*dir.z),kind)${DAY ? ',smoothstep(.10,.02,uWake.x))' /* asleep a few faint currents live inside the drop */ : ''};float R=0.,e=lit(p,way,kind,own.x)*uPartB.w;A=vec4(0.);w=0.;d=0.;
e*=gr.x*(1.+gr.y*mix(1.3,.7,hair))*mix(.16+.10*uT.w,1.,smoothstep(.03,.19,uWake.x));vec4 o=vec4(own.x,own.z,t);vec2 q=move(p,way,loose,who,o)+rise(p,way,loose),q2=move(p+t*2.,way+2.,loose,who,o)+rise(p+t*2.,way+2.,loose);vec2 v=q2-q;v/=length(v)+1e-5;vec2 n=vec2(v.y,-v.x);
A=amp*amp*${TOP}*e*fine;A.x*=1.1;w=theirs(p,hair);float side=(gl_VertexID&1)==1?1.:-1.;R=(side>0.?A.z:A.w)>.004?9.:4.4;R+=1./uTo.z;if(gr.x<.003)R=0.;d=side*R;gl_Position=place(q+n*d);}`, `#version 300 es
precision highp float;${INK(HER + 'in float dry;')}in float d;in vec4 A;in float w;uniform vec4 S;${OUT}
void main(){float x=abs(d),e=A.x*S.y*exp(-d*d*S.x)+A.y*S.w*exp(-d*d*S.z),side=clamp(.5+d,0.,1.);float c=e;e+=mix(A.w,A.z,side)*exp(-x/3.2)*clamp(1.-(x-5.)/4.,0.,1.);o=vec4(e*(1.-.97*w),e*w*1.35,c*(1.-w),0.);${INK('e*=smoothstep(.03,.12,uWake.x)*dry;float W=smoothstep(.10,.45,w);k=vec4(e*(1.-W),0.,e*W,0.);')}}`, 'currents');

    // ---------- dots, sparks that run along the currents, and the threads she ties while she thinks ----------
    const POINT = `#version 300 es
precision highp float;in vec2 q;in vec2 h;${INK('in float dry;')}${OUT}void main(){vec2 e=h*exp(-dot(q,q));o=vec4(e,e.x,0.);${INK('k=vec4(e.x,0.,e.y,0.)*dry;')}}`;
    const SPOT = `out vec2 q;out vec2 h;${INK('out float dry;')}uniform float px;void spot(vec2 p,float m,float s,float w){float v=s*s+max(0.,.25*px*px-.2);m*=s*s/v;float R=m<.004?0.:3.1*sqrt(v)+.6*px;vec2 u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=u*R/sqrt(2.*v);h=vec2(m*(1.-.95*w),m*w*1.35);gl_Position=place(p+u*R);}\n`;
    const PD = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${LIPS}${MOVE}${GROW}${LIT}${SPOT}layout(location=0)in vec4 a;layout(location=1)in vec4 b;layout(location=2)in vec4 c;layout(location=3)in float r;
void main(){float way=b.x*2400.,kind=floor(b.w*3.+.5),hair=kind<.5?1.:0.;vec2 gr=${DAY ? 'mix(soaked(a.xy,kind,0.),' : ''}grown(way,120.*r+waits(a.xy,way,kind),kind)${DAY ? ',smoothstep(.10,.02,uWake.x))' : ''};float t=uT.y,m=a.z*lit(a.xy,way,kind,c.z)*smoothstep(.02,.19,uWake.x)*gr.x*(1.+1.4*gr.y)*uPartB.w;float k=n1(t*(.16+.2*r)+r*97.,r);m*=1.+uT.z*(.22*k+1.6*pow(max(k,0.),6.));
m*=1.+uMore.z*1.5*smoothstep(560.,420.,a.y)*max(0.,.5+n1(t*.7+r*53.,.3));vec2 p=move(a.xy,way,b.y,vec2(hair,kind==2.?1.:0.),vec4(c.z,b.z,c.xy))+rise(a.xy,way,b.y);${INK('dry=onPaper(a.xy,kind);')}spot(p,m,a.w,theirs(a.xy,hair));}`, POINT, 'dots');
    const PATHS = `uniform highp sampler2D PATHS;struct Way{vec2 p;float way,loose,own,kind,r;vec2 dir;};
Way on(int j,float u){float i=clamp(u,0.,1.)*${PATH - 1}.;int k=min(int(i),${PATH - 2});float f=i-float(k);vec4 a=mix(texelFetch(PATHS,ivec2(k,j*2),0),texelFetch(PATHS,ivec2(k+1,j*2),0),f),b0=texelFetch(PATHS,ivec2(k,j*2+1),0),b1=texelFetch(PATHS,ivec2(k+1,j*2+1),0);float kd=floor(b0.x/4.+.01);return Way(a.xy,a.z*2400.,a.w,mix(b0.x,b1.x,f)-4.*kd,kd,b0.y,normalize(mix(b0.zw,b1.zw,f)+1e-5));}\n`;
    const NS = 170, PS = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${LIPS}${MOVE}${GROW}${LIT}${PATHS}${SPOT}uniform vec4 run[${NS}];// path, place on it, light, size
void main(){${INK('dry=1.;')}vec4 s=run[gl_InstanceID];if(s.z<.004){q=vec2(0.);h=vec2(0.);gl_Position=vec4(2.,2.,0.,1.);return;}Way w=on(int(s.x),s.y);float hair=w.kind<.5?1.:0.;vec2 p=move(w.p,w.way,w.loose,vec2(hair,w.kind==2.?1.:0.),vec4(w.r,w.own,w.dir));spot(p,s.z*uPartB.w*${DAY ? 'soaked(w.p,w.kind,0.)' : 'grown(w.way,waits(w.p,w.way,w.kind),w.kind)'}.x,s.w,theirs(w.p,hair)*.8);}`, POINT, 'sparks');
    const NT = 96, SEG = 12, PT = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${LIPS}${MOVE}${GROW}${LIT}uniform vec4 ends[${NT}],how[${NT}],ea[${NT}],eb[${NT}];uniform float px;out vec2 q;out vec4 kk;// how: from, to, light, bow. ea, eb: way, loose, own, number of both ends
vec2 at(vec2 p,vec4 e){return move(p,e.x,e.y,vec2(p.y<196.||abs(p.x-573.)>142.?1.:0.,p.y<196.||abs(p.x-573.)>142.?0.:1.),vec4(e.w,0.,1.,0.));}
void main(){int i=gl_InstanceID;vec4 h=how[i];q=vec2(0.);kk=vec4(0.);if(h.z<.004){gl_Position=vec4(2.,2.,0.,1.);return;}vec2 a=at(ends[i].xy,ea[i]),b=at(ends[i].zw,eb[i]),d=b-a;float u=float(gl_VertexID>>1)/${SEG}.,s=mix(h.x,h.y,u),L=length(d);vec2 n=vec2(-d.y,d.x);
vec2 p=a+d*s+n*h.w*4.*s*(1.-s),t=normalize(d+n*h.w*4.*(1.-2.*s));float w=4.+1.6*px;q=vec2(u,(float(gl_VertexID&1)*2.-1.)*w);kk=vec4(h.z,s,h.y,L);gl_Position=place(p+vec2(t.y,-t.x)*q.y);}`, `#version 300 es
precision highp float;uniform float px;in vec2 q;in vec4 kk;${OUT}void main(){vec4 K=kk;float v=.30+.25*px*px*.8,l=(K.z-K.y)*K.w,head=exp(-l/9.)*smoothstep(1.,.86,K.z);o=vec4(K.x*smoothstep(-.5,3.,l)*(.55+2.6*head)*(.6/sqrt(v))*exp(-q.y*q.y/(2.*v))+K.x*.10*exp(-abs(q.y)/1.8),0.,0.,0.);${INK('k=vec4(o.r*.8,0.,0.,0.);')}}`, 'threads');

    // ---------- the star ----------
    // the rays of the core, as the picture has them: direction, strength. They run on into the currents
    const RAYS = [.209, 1.42, .401, 1.71, .602, 1.01, .803, 1.71, 1.204, 1.73, 1.553, 1.88, 1.71, 1.84, 2.068, 1.56, 2.356, 1.79, 2.531, 1, 2.74, 1.67, 2.95, 1.23, 3.307, 1.61, 3.526, 1, 3.822, 1.72, 4.198, 1.4, 4.477, 1.86, 4.704, 2.4, 4.939, 1.3, 5.149, 1.73, 5.367, .86, 5.524, 1.29, 5.838, 1.09, 6.109, 1.93], NR = RAYS.length / 2, rays = Array.from({ length: NR }, (_, i) => `vec3(${Math.cos(RAYS[i * 2]).toFixed(5)},${Math.sin(RAYS[i * 2]).toFixed(5)},${(RAYS[i * 2 + 1] - .45).toFixed(3)})`).join(',');
    const PROFILE = [9, 8.5, 7, 5.5, 4.5, 3.9, 3.5, 3.22, 3.03, 2.9, 2.79, 2.69, 2.59, 2.48, 2.36, 2.24, 2.1, 1.93, 1.86, 1.78, 1.7, 1.62, 1.55, 1.48, 1.41, 1.34, 1.27, 1.2, 1.13, 1.06], tail = [[60, 1.0], [80, .64], [100, .43], [120, .29], [140, .21], [160, .15], [180, .1], [210, .055], [260, .012], [300, 0]], prof = new Float32Array(152); for (let i = 0; i < 152; i++) { const r = i * 2; if (i < 30) prof[i] = PROFILE[i]; else { let j = 0; while (j < tail.length - 2 && tail[j + 1][0] < r) j++; prof[i] = mix(tail[j][1], tail[j + 1][1], clamp((r - tail[j][0]) / (tail[j + 1][0] - tail[j][0]))); } }
    const starT = Kit.texture(gl, { w: 152, h: 1, as: deep ? 'r16f' : 'r32f', data: deep ? Uint16Array.from(prof, x => { if (!x) return 0; const e = Math.floor(Math.log2(x)); return (e + 15) << 10 | Math.round((x / 2 ** e - 1) * 1024) & 1023; }) : prof });
    const PA = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${LIPS}${MOVE}out vec2 q;void main(){vec2 u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;float R=302.*max(uStar.x,.12)+3./uTo.z;q=u*R;gl_Position=place(move(vec2(${STAR}),0.,0.,vec2(0.),vec4(0.))+q);}`, `#version 300 es
precision highp float;${HER}uniform sampler2D A;uniform float px;in vec2 q;${OUT}
const vec3 RAY[24]=vec3[24](${rays});
void main(){float r=length(q),s=uStar.x,x=r/s;float d=textureLod(A,vec2((min(x*.5,150.)+.5)/152.,.5),0.).r*uStar.y;
// rays: fine, uneven, they breathe; seen only when the star flares or stands alone
float a=atan(q.y,q.x),f=uStar.w;if(f>.004){float k_=pow(max(0.,.40+.24*sin(a*13.+1.3+.7*sin(a*4.+uT.y*.21))+.24*sin(a*23.+.7-uT.y*.13)+.22*sin(a*41.+2.9+.8*sin(a*5.+uT.y*.17))),4.),L=(50.+110.*k_)*s;d+=f*k_*2.2*exp(-r/L*2.6)*smoothstep(2.,14.,r/s);}
// and the rays that spring from her core: straight, fine, each breathes a little. A loud syllable lets them grow
float c=0.,R=29.+26.*uVoice.y*uVoice.x;if(x<R*2.2){float z=mix(1.,s,.4)/s;float e=.25*px*px;for(int i=0;i<24;i++){vec3 n=RAY[i];float u=dot(q,n.xy);if(u<=0.)continue;float v=q.x*n.y-q.y*n.x,w=.48+.015*min(x,40.),l=R*(.8+.35*n.z+.12*n1(uT.y*.5+float(i)*7.3,.4));c+=n.z*w/sqrt(w*w+e)*exp(-.5*v*v/(w*w+e))*exp(-u*u/(l*l));}
c*=3.1*uStar.y*smoothstep(2.,10.,x)*smoothstep(R*2.2,R*1.1,x)*smoothstep(.25,.55,s);}
d+=c;float a_=1.-.75*uStar.z*smoothstep(64.,8.,x);
o=vec4(d*a_,d*uStar.z*.55*smoothstep(64.,8.,x),(d*exp(-x*x/1300.)+c*.5)*(1.-.75*uStar.z),d*a_);${INK('k=vec4(0.);')}}`, 'star');

    // the line that climbs from the throat to the crown while her face is still dark, and gives itself up to the face when it comes
    const PW = make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${LIPS}${MOVE}uniform vec2 climb;uniform float px;out vec2 q;void main(){float u=float(gl_VertexID>>1)/28.,y=mix(690.,climb.x-6.,u),s=(gl_VertexID&1)==0?-1.:1.,R=8.+px;q=vec2(s*R,y);
gl_Position=place(move(vec2(573.,y),0.,0.,vec2(0.,smoothstep(650.,560.,y)),vec4(0.))+vec2(s*R,0.));}`, `#version 300 es
precision highp float;uniform vec2 climb;uniform float px;in vec2 q;${OUT}void main(){float e=.25*px*px,h=max(q.y-climb.x,0.),g=climb.y*smoothstep(690.,630.,q.y)*smoothstep(0.,26.,h),w=.40+.25*smoothstep(300.,600.,q.y),c=w/sqrt(w*w+e)*exp(-.5*q.x*q.x/(w*w+e))*(1.7+1.6*exp(-h/45.)),d=c+.42*exp(-abs(q.x)/2.6)*smoothstep(8.,5.,abs(q.x));o=vec4(d*g,0.,c*g,0.);${INK('k=vec4(d*g*.4,0.,0.,0.);')}}`, 'line');

    // ---------- COMPOSE: the sum of all light becomes colour ----------
    const PC = Kit.full, COMPOSE = make(Kit.FULL, `#version 300 es
precision highp float;uniform sampler2D A;uniform vec3 you;uniform float dusk,raw,loud,far;out vec4 o;
void main(){vec4 e=texelFetch(A,ivec2(gl_FragCoord.xy),0);if(raw>.5){o=e;return;}float d=e.r,x=max(d-1.05,0.),w=e.b;
// loud: where many currents lie together the light would run into one flat white. There it stays cyan, and only a core that stands out from what is beside it turns white
if(loud>.004&&d>1.6){ivec2 q=ivec2(gl_FragCoord.xy),n=textureSize(A,0)-1;int r=int(far);float m=.25*(texelFetch(A,clamp(q+ivec2(r,0),ivec2(0),n),0).b+texelFetch(A,clamp(q-ivec2(r,0),ivec2(0),n),0).b+texelFetch(A,clamp(q+ivec2(0,r),ivec2(0),n),0).b+texelFetch(A,clamp(q-ivec2(0,r),ivec2(0),n),0).b);
float k=loud*clamp(1.-e.a/max(d,.01),0.,1.)*(1.-.85*smoothstep(1.05,1.5,w/max(m,.01)));x/=1.+.42*k*x;w/=1.+.12*k*w;}vec3 c=vec3(.095*x*x+.12*w*sqrt(w)/(1.+.12*w),d,d*(1.291+.103*min(d,2.6)));
// at dusk her whites turn a little warmer, her cyan stays
c+=dusk*vec3(.06*x*x+.05*w+.03*d,.01*d,-.10*d);c+=e.g*you*1.5;o=vec4(1.-exp(-c),0.);}`, 'compose');

    // ---------- WATER, by day only: her body ----------
    const PB = DAY && make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${LIPS}${MOVE}${GROW}uniform float layer;out vec2 p;out float f;
void main(){p=vec2(gl_VertexID%${NX},gl_VertexID/${NX})*${GAP}.+vec2(${SX0}.,${SY0}.);vec4 a=mapA(p),b=mapB(p);f=layer<.5?b.x:b.x/(b.x+b.y+1e-3);float w=740.+a.y*1000.,low=max(p.y-1402.,0.);vec2 z=water(p).ba;gl_Position=place(layer<.5?move(p,w,a.z*z.y,vec2(1.,0.),vec4(.5,z.x,0.,0.))+rise(p,w,a.z*z.y):move(p,640.+low,smoothstep(0.,260.,low)*.5,vec2(0.,f),vec4(0.)));}`, `#version 300 es
precision highp float;${HER}${GROW}${Kit.GLSL.place}uniform sampler2D MASK;uniform float layer;in vec2 p;in float f;${OUT}
void main(){vec2 u=(p-vec2(${SX0}.,${SY0}.)+.5)/vec2(${SW}.,${SH}.);vec3 m=textureLod(MASK,u,0.).rgb*20.-10.;float s=layer<.5?m.x:m.y,old=1.;if(s<-9.5&&(uWake.x>.9999||layer<.5||m.z<-9.5))discard;
// waking: the front of the water is an edge like every other, crisp and round. Where hair will lie on her, her own smooth outline is shown until it does
if(uWake.x<.9999){int c=layer<.5?1:0;if(c==0)s=mix(m.z,s,smoothstep(.01,.05,uWake.x-water(p).g));float T=reach(p,c)+(c==0?3.:1.)*sin(p.x*.017+uT.x*2.3)*sin(p.y*.015-uT.x*1.9),R=c==0?14.:5.,h=clamp(.5+.5*(T-s)/R,0.,1.);s=mix(T,s,h)-R*h*(1.-h);if(s<-9.5)discard;old=clamp(T/110.,0.,1.);}
o=vec4(0.);k=vec4(0.,clamp(s,-10.,10.)+10.,0.,old);}`, 'water');
    // asleep: one drop of it hangs on the line, and the star breathes inside
    const PQ = DAY && make(`#version 300 es
precision highp float;${Kit.GLSL.place}${HER}${LIPS}${MOVE}out vec2 q;void main(){q=(vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.)*vec2(300.,110.);gl_Position=place(move(vec2(${STAR}),0.,0.,vec2(0.),vec4(0.))+q);}`, `#version 300 es
precision highp float;${HER}${Kit.GLSL.place}in vec2 q;${OUT}
void main(){float R=44.*sqrt(uStar.x/.24)+0.*uT.w;R=min(R,72.);float r=length(q),s=R-r,x=abs(q.x),n=7.5*exp(-max(x-R*.8,0.)/34.)*smoothstep(.20,.06,uWake.x)-abs(q.y)-.35,h=clamp(.5+.5*(s-n)/12.,0.,1.);s=mix(n,s,h)+12.*h*(1.-h);s-=20.*smoothstep(170.,290.,x);if(s<-9.5)discard;
// a lens: what the star sends out gathers at the lower edge
float t=r/R,c=smoothstep(.15,1.,q.y/max(r,1.));o=vec4(.95*c*exp(-pow((t-.84)/.075,2.))+.35*c*exp(-pow((t-.74)/.16,2.))+.16*smoothstep(1.,.2,t)+.20*smoothstep(-.2,-1.,q.y/max(r,1.))*exp(-pow((t-.86)/.05,2.)),0.,0.,0.);o*=smoothstep(.24,.12,uWake.x);o*=step(0.,s);k=vec4(0.,clamp(s,-10.,10.)+10.,0.,smoothstep(.15,.07,uWake.x));}`, 'drop');
    const PM = DAY && make(Kit.FULL, `#version 300 es
precision highp float;uniform sampler2D A,B;uniform vec3 you,bg;uniform float loud,far,k_,raw;out vec4 o;${Kit.GLSL.ink}
void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec4 e=texelFetch(A,q,0),m=texelFetch(B,q,0);if(raw>.5){o=e;return;}float s=m.g-10.,C=clamp(s*k_+.5,0.,1.);
// on the paper: ink. The faintest goes softly to nothing
float K=m.r*.45;K=K*K/(K+.02);vec3 T=exp(-vec3(K*(2.45+5.5*K*K*K),K,K*(.70+.06*smoothstep(.7,1.5,K))));float y=m.b*.55;T*=exp(-y*you);vec4 p=ink(T,bg);if(C<=0.){o=p;return;}
// in the water: light, by the law of the night. At the very edge it stays dark
float rim=.80+.20*smoothstep(-.3,1.6,s);float d=e.r*rim+.10;if(m.a<1.){float n=1.-m.a;d+=n*(.30*n+.95*exp(-pow((s-3.4)/1.9,2.)));}/* fresh water glows a little, and its front has the bright rim of the sleeping drop */float x=max(d-1.05,0.),w=e.b*rim;
if(loud>.004&&d>1.6){ivec2 n=textureSize(A,0)-1;int r=int(far);float M=.25*(texelFetch(A,clamp(q+ivec2(r,0),ivec2(0),n),0).b+texelFetch(A,clamp(q-ivec2(r,0),ivec2(0),n),0).b+texelFetch(A,clamp(q+ivec2(0,r),ivec2(0),n),0).b+texelFetch(A,clamp(q-ivec2(0,r),ivec2(0),n),0).b);
float k=loud*clamp(1.-e.a/max(d,.01),0.,1.)*(1.-.85*smoothstep(1.05,1.5,w/max(M,.01)));x/=1.+.42*k*x;w/=1.+.12*k*w;}
vec3 c=vec3(.095*x*x+.12*w*sqrt(w)/(1.+.12*w),d,d*(1.291+.103*min(d,2.6)));c+=e.g*rim*vec3(1.75,.72,.13);// the person's amber, lit from behind
o=mix(p,vec4(1.-exp(-c),1.),C);}`, 'day');

    // the thin line of the page runs into the star. Where she stands it would cross her: there it is taken back, softly
    const PH = make(`#version 300 es
precision highp float;${Kit.GLSL.place}uniform float line;out vec2 q;void main(){vec2 u=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=vec2(u.x*760.,u.y);vec4 g=place(vec2(573.+q.x,0.));gl_Position=vec4(g.x,1.-(line+u.y*34.)*2./uRes.y,0.,1.);}`, `#version 300 es
precision highp float;uniform vec3 bg;uniform float open;in vec2 q;out vec4 o;void main(){float a=open*smoothstep(1.,.5,abs(q.y))*(1.-smoothstep(mix(20.,360.,open),mix(120.,640.,open),abs(q.x)));o=vec4(bg*a,a);}`, 'line');

    await ready();

    // ---------- her state ----------
    const past = Kit.texture(gl, { w: 64, h: 2, as: 'r8', data: new Uint8Array(128) }), pastB = new Uint8Array(128), U = new Float32Array(4 * 12), ubo = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferData(gl.UNIFORM_BUFFER, U.byteLength, gl.DYNAMIC_DRAW); gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    const log = new Float64Array(256 * 3), DEG = Math.PI / 180, put = (i, a, b, c, d) => { U[i * 4] = a; U[i * 4 + 1] = b; U[i * 4 + 2] = c; U[i * 4 + 3] = d; }; let any = random(39);
    const run = new Float32Array(NS * 4), pace = new Float32Array(NS), life = new Float32Array(NS), headPaths = [], allPaths = []; for (let j = 0; j < NPATH; j++) { allPaths.push(j); const a = j * 2 * PATH * 4, m = a + 32 * 4; if (paths[m + 1] < 470 && pkind[j] !== 1) headPaths.push(j); }
    // the threads of a thought: pairs of dots in her hair and on her forehead that lie near each other
    const ends = new Float32Array(NT * 4), how = new Float32Array(NT * 4), ea = new Float32Array(NT * 4), eb_ = new Float32Array(NT * 4), beat = new Float32Array(NT), turn = new Float32Array(NT); {
      const R = random(23), knots = []; for (let i = 0; i < ND && knots.length < 74; i++) { const o = i * 13, x = dots[o], y = dots[o + 1], brow = Math.abs(x - 573) < 146; if (y < 44 || y > (brow ? 268 : 330) || x < 250 || x > 905 || dots[o + 2] < (brow && y > 200 ? .10 : .14)) continue; if (knots.every(k => Math.hypot(dots[k] - x, dots[k + 1] - y) > (brow ? 34 : 40))) knots.push(o); }
      // every knot is tied to its nearest ones: a net, not single strokes. It is tied from the crown outwards
      const all = []; for (const a of knots) knots.filter(b => b !== a).map(b => [Math.hypot(dots[a] - dots[b], dots[a + 1] - dots[b + 1]), b]).sort((p, q) => p[0] - q[0]).slice(0, 3).forEach(([L, b]) => { const c = Math.hypot(dots[a] - 577, dots[a + 1] - 180) < Math.hypot(dots[b] - 577, dots[b + 1] - 180) ? [a, b] : [b, a]; if (L < 92 && !all.some(e => e[0] === c[0] && e[1] === c[1])) all.push(c); });
      all.slice(0, NT).forEach(([a, b], n) => { ends.set([dots[a], dots[a + 1], dots[b], dots[b + 1]], n * 4); ea.set([dots[a + 4] * 2400, dots[a + 5], dots[a + 6], dots[a + 10]], n * 4); eb_.set([dots[b + 4] * 2400, dots[b + 5], dots[b + 6], dots[b + 10]], n * 4); how[n * 4 + 3] = (R() - .5) * .30; beat[n] = 3.2 + 1.8 * R(); turn[n] = (1 - Math.hypot(dots[a] - 577, dots[a + 1] - 180) / 380 + .35 * R() + 1) % 1; }); }
    const Z = {}; function reset() { any = random(39); Object.assign(Z, { head: 255, voice: 0, person: 0, t: 0, water: 20, light: 40, still: 1, breath: .3, odd: .9, long: 5.2, from: -.7, high: .8, low: -.7, turn: .4, rest: .92, yaw: 0, pitch: 0, roll: 0, fresh: true, tx: 0, ty: 0, ton: 0, smile: 1, thinks: 0, gx: 0, gy: 0, loud: 0, flare: 0, warm: 0 }); log.fill(0); for (let i = 0; i < 256; i++) log[i * 3] = -100 + i * .01; for (let i = 0; i < NS; i++) { spawn(i, false); run[i * 4 + 1] = any(); life[i] = any(); } remember(); }
    function spawn(i, think) { const l = think && headPaths.length ? headPaths : allPaths, j = l[any() * l.length | 0]; run[i * 4] = j; run[i * 4 + 1] = 0; pace[i] = (think ? 95 + 110 * any() : 26 + 46 * any()) / plen[j]; run[i * 4 + 3] = .75 + .55 * any() ** 3; life[i] = .3 + .7 * any(); }

    // how loud it was a moment ago, seen from now: her own record at the times of the pictures, so that the light runs evenly and not in steps (from "sky")
    function remember() {
      for (let i = 0, k = Z.head; i < 64; i++) { const t = Z.t - i * .025; let a = (k - 1) & 255; while (log[a * 3] > t && a !== Z.head) { k = a; a = (a - 1) & 255; } const ta = log[a * 3], tb = log[k * 3], f = tb > ta ? clamp((t - ta) / (tb - ta)) : 1; pastB[i] = clamp(mix(log[a * 3 + 1], log[k * 3 + 1], f)) * 255; pastB[64 + i] = clamp(mix(log[a * 3 + 2], log[k * 3 + 2], f)) * 255; }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, past.t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 2, gl.RED, gl.UNSIGNED_BYTE, pastB); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    }
    const curve = (x, ...k) => { let i = 0; while (i < k.length - 2 && k[i + 1][0] < x) i++; const [a, va] = k[i], [b, vb_] = k[i + 1]; return mix(va, vb_, clamp((x - a) / (b - a))); };
    function tell(s) {
      const far = x => 1.45 * x / (.45 + Math.abs(x)), p = s.parts, m = s.mouth, e = s.eyes, W = s.wake, hear = s.hear.on, bare = s.bare ? 0 : 1, talk = s.voice.on;
      const br = (Z.breath < Z.turn ? mix(Z.from, Z.high, smooth(0, Z.turn, Z.breath)) : mix(Z.high, Z.low, smooth(Z.turn, Z.rest, Z.breath))) * (1 - .55 * talk) * bare;
      put(0, Z.water, Z.light, bare * Z.still, br); put(1, (s.head.yaw + Z.gx) * DEG, (s.head.pitch + Z.gy) * DEG, s.head.roll * DEG, .028 * hear * bare); put(2, Z.yaw, Z.pitch, Z.roll, 3.4 * Math.max(talk, m.press) * (1 - smooth(.01, .10, m.open)));
      // the fronts of the light while she wakes
      put(3, W, curve(W, [0, 128], [.07, 132], [.13, 165], [.30, 520], [.60, 1180], [.80, 1900], [1, 3400]), curve(W, [.18, 300], [.27, 420], [.42, 1010], [.58, 1500], [1, 2100]), curve(W, [.33, 700], [.43, 960], [.86, 2850], [1, 3400]));
      put(4, (clamp((m.open - .05) / .95) ** .62 * (33 - 3 * m.round - 9 * m.wide) + 8 * m.round * smooth(0, .12, m.open)) * (1 - m.press), 1 + .13 * m.wide * (1 - m.round) - .39 * m.round - .03 * m.press - .20 * smooth(.15, 1, m.open) * (1 - m.round) * (1 - .8 * m.wide), m.round, m.press); put(5, talk, Z.voice, s.voice.beat, bare ? Z.smile : 1); put(6, e.left, e.right, far(e.x), far(e.y)); put(7, s.brow, hear, s.think, Z.small || 0);
      put(8, p.mind, p.eyes, p.voice, p.tone); put(9, p.hear, p.draw, (p.mind + p.eyes + p.voice + p.tone + p.hear + p.draw) / 6, 1); put(10, Z.tx, Z.ty, Z.ton * bare, 0);
      // the star: small and breathing while she sleeps, two beats like a heart, then it opens
      const beat2 = smooth(0, .025, W) * smooth(.075, .03, W) + 1.25 * smooth(.075, .105, W) * smooth(.17, .115, W), open = smooth(.07, .36, W), tone = .25 + .75 * p.tone; put(11, mix(.24 + .016 * br + .10 * beat2, DAY ? .87 : 1, open) * (1 + .035 * Z.loud + .012 * br * open), (mix(.74 + .16 * br + .7 * beat2, 1, open) + .42 * Z.loud * open - .22 * s.think * bare) * tone, .85 * hear * (.30 + .70 * Z.person), (.10 * open * (1 - smooth(.22, .42, W)) * 8 + .35 * beat2 + .30 * Z.loud) * tone);
    }
    function step(s) {
      const dt = s.dt, hear = s.hear.on, slow = s.calm ? .10 : 1; Z.t += dt; Z.water += dt * slow * (1 - .72 * hear); Z.light += dt * (s.calm ? .35 : 1) * (1 - .4 * hear); Z.still += ((s.calm ? .4 : 1 - .35 * hear) - Z.still) * (1 - Math.exp(-dt * 1.6));
      Z.breath += dt / Z.long; while (Z.breath >= 1) { Z.breath -= 1; const a = any(), b = any(), c = any(); Z.from = Z.low; Z.long = 3.8 + 5 * (Z.odd = Math.abs(Z.odd - .28 - .5 * a)); Z.high = .2 + .8 * b; Z.low = -.35 - .65 * c; Z.turn = .30 + .16 * any(); Z.rest = .72 + .25 * any(); } // no breath is like the one before
      const k = Z.fresh ? 1 : 1 - Math.exp(-dt / .5), soon = 1 - Math.exp(-dt / .026); const g = Z.fresh ? 1 : 1 - Math.exp(-dt / .22), lk = 1 - .5 * (s.eyes.left + s.eyes.right); Z.gx += (2.2 * s.eyes.x * lk - Z.gx) * g; Z.gy += (1.5 * s.eyes.y * lk - Z.gy) * g; Z.yaw += ((s.head.yaw + Z.gx) * DEG - Z.yaw) * k; Z.pitch += ((s.head.pitch + Z.gy) * DEG - Z.pitch) * k; Z.roll += (s.head.roll * DEG - Z.roll) * k;
      const calmFace = 1 - Math.max(s.voice.on, s.think, .8 * hear); Z.smile = Z.fresh ? calmFace : Z.smile + (calmFace - Z.smile) * (1 - Math.exp(-dt * (calmFace > Z.smile ? 1.6 : 6))); Z.fresh = false;
      Z.voice += (s.voice.loud * s.voice.on - Z.voice) * soon; Z.loud += (s.voice.loud * s.voice.on - Z.loud) * (1 - Math.exp(-dt / .05)); Z.flare = Math.max(Z.voice, Z.flare * Math.exp(-dt / .4)); Z.person += (s.hear.loud * hear - Z.person) * soon; Z.head = (Z.head + 1) & 255; log[Z.head * 3] = Z.t; log[Z.head * 3 + 1] = Z.voice; log[Z.head * 3 + 2] = Z.person;
      Z.thinks += (s.think - Z.thinks) * (1 - Math.exp(-dt * 2.2)); const think = Z.thinks, many = s.calm ? .35 : 1;
      for (let i = 0; i < NS; i++) { const o = i * 4, mine = i < 90; /* the first ones think with her */ run[o + 1] += dt * slow * pace[i] * (1 - .5 * hear); if (run[o + 1] >= 1) spawn(i, mine && think > .3); const u = run[o + 1], on = smooth(0, .16, u) * smooth(1, .78, u), hd = pkind[run[o]] !== 1; run[o + 2] = on * life[i] * (mine && think > .02 ? mix(.55, hd ? 2.0 : .3, think) : .60) * many * (hd ? 1 : 1 - .5 * think); }
      for (let i = 0; i < NT; i++) { const o = i * 4; turn[i] += dt * (s.calm ? .4 : 1) / (beat[i] || 1); if (turn[i] >= 1) turn[i] -= 1; const u = turn[i], g = smooth(.04, .26, u); how[o] = 0; how[o + 1] = g; how[o + 2] = think > .02 ? beat[i] ? think * .85 * smooth(.03, .08, u) * smooth(.98, .60, u) : 0 : 0; }
      const q = s.touch, u = 1 - Math.exp(-dt * 6); if (q.on > .02) { if (Z.ton < .02) { Z.tx = q.x; Z.ty = q.y; } Z.tx += (q.x - Z.tx) * u; Z.ty += (q.y - Z.ty) * u; } Z.ton += (q.on - Z.ton) * u; if (Z.ton < 1e-3) Z.ton = 0;
      tell(s); remember();
    }

    // ---------- draw ----------
    const thin = px => Math.max(0, (.5 * px) ** 2 - .25), wide = (q, more) => { const e = q * q + more; return [1 / (2 * e), Math.sqrt(q * q / e)]; }, S4 = new Float32Array(4);
    const sheets = new Map(); function sheet(w, h) { const k = w * 16384 + h; let t = sheets.get(k); if (t) { sheets.delete(k); sheets.set(k, t); return t; } if (sheets.size > 5) { const [a, b] = sheets.entries().next().value; Kit.drop(gl, b, b.water); sheets.delete(a); } t = Kit.target(gl, w, h, { as: 'rgba16f', smooth: false });
      if (DAY) { const b = Kit.texture(gl, { w, h, as: 'rgba16f', smooth: false }); gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, b.t, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); t.b = null; t.water = b; } sheets.set(k, t); return t; }
    function draw(s, v) {
      if (Z.fresh) tell(s); const k = v.to[2], px = 1 / k, more = thin(px), d = s.detail || 0; U[31] = smooth(3.5, 12, px); gl.bindBuffer(gl.UNIFORM_BUFFER, ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, U); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, ubo);
      const t = sheet(v.W, v.H), W = s.wake, all = !s.only; gl.bindFramebuffer(gl.FRAMEBUFFER, t.f); gl.viewport(0, 0, v.W, v.H);
      // only the part of the window where she is
      const x0 = clamp(Math.floor(v.to[0] - 90 * k), 0, v.W), x1 = clamp(Math.ceil(v.to[0] + 1210 * k), 0, v.W), y0 = clamp(Math.floor(v.to[1] - 80 * k), 0, v.H), y1 = clamp(Math.ceil(v.to[1] + 1800 * k), 0, v.H); if (x1 <= x0 || y1 <= y0) { gl.bindFramebuffer(gl.FRAMEBUFFER, v.fb); return; } gl.enable(gl.SCISSOR_TEST); gl.scissor(x0, v.H - y1, x1 - x0, y1 - y0);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      const use = P => { gl.useProgram(P.p); Kit.place(gl, P.u, v); gl.uniform3f(P.u.uTo, v.to[0] + .5 * k, v.to[1] + .5 * k, k); if (P.u.PAST) Kit.bind(gl, P.u, 'PAST', 5, past); if (P.u.MAPA) Kit.bind(gl, P.u, 'MAPA', 6, mapA); if (P.u.MAPB) Kit.bind(gl, P.u, 'MAPB', 7, mapB); if (P.u.WATER) Kit.bind(gl, P.u, 'WATER', 4, waterT); if (P.u.px) gl.uniform1f(P.u.px, px); };
      if (DAY && all) { // the water first: the greater distance to the edge wins, wherever two layers meet
        gl.blendEquation(gl.MAX); use(PB); Kit.bind(gl, PB.u, 'MASK', 0, maskT); gl.bindVertexArray(vn); for (const l of [0, 1]) if (l ? W > .06 : W > .3) { gl.uniform1f(PB.u.layer, l); gl.drawElements(gl.TRIANGLE_STRIP, net.length, gl.UNSIGNED_SHORT, 0); }
        if (W < .45) { use(PQ); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } gl.blendEquation(gl.FUNC_ADD);
      }
      if ((all || s.only === 'soft') && W > .02) { use(PV); Kit.bind(gl, PV.u, 'A', 0, softT); Kit.bind(gl, PV.u, 'EYES', 1, eyesT); if (d) gl.uniform1f(PV.u.px, Math.max(1, px)); gl.bindVertexArray(vn); gl.drawElements(gl.TRIANGLE_STRIP, net.length, gl.UNSIGNED_SHORT, 0); }
      if (all || s.only === 'lines') { use(PL); [S4[0], S4[1]] = wide(.52, more); [S4[2], S4[3]] = wide(1.4, more); gl.uniform4fv(PL.u.S, S4); gl.uniform1f(PL.u.fine, d === 0 ? 1 : d === 1 ? 1.08 : 1.2); gl.bindVertexArray(va); gl.drawElements(gl.TRIANGLE_STRIP, upto[d === 0 ? nl : d === 1 ? nl * .42 | 0 : nl * .14 | 0], gl.UNSIGNED_INT, 0); }
      if (all) {
        use(PD); gl.bindVertexArray(vd); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, d === 0 ? ND : d === 1 ? ND * .5 | 0 : ND * .15 | 0); gl.bindVertexArray(empty);
        if (W > .5) { use(PS); Kit.bind(gl, PS.u, 'PATHS', 0, pathT); gl.uniform4fv(PS.u.run, run); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, d ? 90 : NS); }
        if (Z.thinks > .02 && d < 2) { use(PT); gl.uniform4fv(PT.u.ends, ends); gl.uniform4fv(PT.u.how, how); gl.uniform4fv(PT.u.ea, ea); gl.uniform4fv(PT.u.eb, eb_); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, SEG * 2 + 2, NT); }
        const up = DAY ? smooth(.19, .21, W) * smooth(.41, .36, W) : smooth(.20, .25, W) * smooth(.50, .41, W); if (up > .004) { use(PW); gl.uniform2f(PW.u.climb, DAY ? curve(W, [.19, 690], [.258, 520], [.286, 430], [.33, 280], [.355, 206], [1, 206]) : curve(W, [.20, 640], [.31, 400], [.40, 196], [1, 196]), up); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 58); }
        use(PA); Kit.bind(gl, PA.u, 'A', 0, starT); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      if (DAY) { gl.bindFramebuffer(gl.FRAMEBUFFER, v.fb); gl.viewport(0, 0, v.W, v.H); gl.useProgram(PM.p); const u = PM.u, y = s.col.you, g = s.col.bg; Kit.bind(gl, u, 'A', 0, t); Kit.bind(gl, u, 'B', 1, t.water); gl.uniform3f(u.you, -Math.log(y[0] / g[0]), -Math.log(y[1] / g[1]), -Math.log(y[2] / g[2])); gl.uniform3fv(u.bg, g); gl.uniform1f(u.k_, k); gl.uniform1f(u.raw, s.raw ? 1 : 0); gl.uniform1f(u.far, Math.max(1, Math.round(1.8 * k))); gl.uniform1f(u.loud, Math.min(1, Z.flare * 1.5));
        gl.blendFunc(gl.ONE, s.raw ? gl.ZERO : gl.ONE_MINUS_SRC_ALPHA); Kit.cover(gl); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(null); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); return; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, v.fb); gl.viewport(0, 0, v.W, v.H); const open = smooth(.12, .5, W); if (v.line >= 0 && open > .01 && !s.raw) { use(PH); gl.uniform1f(PH.u.line, v.line); gl.uniform1f(PH.u.open, open); gl.uniform3fv(PH.u.bg, s.col.bg); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } gl.useProgram(COMPOSE.p); Kit.bind(gl, COMPOSE.u, 'A', 0, t); const y = s.col.you; gl.uniform3f(COMPOSE.u.you, -Math.log(1 - Math.min(y[0], .97) * .95) / 2, -Math.log(1 - Math.min(y[1], .97) * .95) / 2, -Math.log(1 - Math.min(y[2], .97) * .9) / 2); gl.uniform1f(COMPOSE.u.dusk, s.light.dusk || 0); gl.uniform1f(COMPOSE.u.raw, s.raw ? 1 : 0); gl.uniform1f(COMPOSE.u.far, Math.max(1, Math.round(1.8 * k))); gl.uniform1f(COMPOSE.u.loud, Math.min(1, Z.flare * 1.5));
      if (s.raw) gl.blendFunc(gl.ONE, gl.ZERO); else gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ZERO, gl.ONE); Kit.cover(gl); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(null); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    const WHERE = { mouth: [574, 502], eyes: [572, 349], heart: STAR, crown: [578, 170] };
    reset();
    return {
      step, draw, reset, where: k => WHERE[k],
      free() { Kit.drop(gl, softT, eyesT, mapA, mapB, past, pathT, starT, maskT, waterT, ...sheets.values(), ...[...sheets.values()].map(t => t.water)); sheets.clear(); for (const b of [vb, eb, nb, dbuf, ubo]) gl.deleteBuffer(b); for (const a of [va, vn, vd, empty]) gl.deleteVertexArray(a); for (const P of programs) gl.deleteProgram(P.p); }
    };
  }
};
